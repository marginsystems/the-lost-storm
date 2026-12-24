import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry, IUniform } from 'three';
import { ShaderChunk, ShaderLib } from 'three';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import { threeSource } from '../../test/three-source-support.ts';
import { clearOfOwnShade, patchWallShader, wallGeometry } from './cave-walls.ts';
import { patchPropShader } from './prop-surface.ts';
import { patchZoneLightShader } from './zone-light-bake.ts';

type Stage = 'vertexShader' | 'fragmentShader';

interface WallShader extends Record<Stage, string> {
  uniforms: Record<string, IUniform>;
}

const LOOK: CaveWallLook = { id: 'cave', surface: 'cave_wall', tall: 5, low: 1, ragged: 1, shade: '#ffffff', gain: 1 };
const STAGES: readonly Stage[] = ['vertexShader', 'fragmentShader'];
const PROGRAM: string = threeSource('renderers', 'webgl', 'WebGLProgram.js');
const SHADOWS: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'shadowmap_vertex.glsl.js');
const SHADOW_LINE: string = 'shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );';
const CHUNKS: ReadonlyMap<string, string> = new Map<string, string>(Object.entries(ShaderChunk));
const TYPES: string = 'float|int|vec2|vec3|vec4|mat3|mat4|DirectionalLightShadow|ReflectedLight|PhysicalMaterial';
const LANGUAGE: ReadonlySet<string> = new Set<string>(
  'void float vec2 vec3 vec4 varying attribute invariant gl_Position if discard ifdef endif USE_MAP gl_FragCoord gl_FragColor mix smoothstep fract dot cross length max exp sign normalize fwidth dFdx dFdy'.split(' '),
);

function whole(source: string): string {
  return source.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_: string, name: string): string => whole(must(CHUNKS.get(name), name)));
}

function dressed(): WallShader {
  const shader: WallShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 3, wet: 0.5, ground: 0 });
  patchZoneLightShader(shader);
  return shader;
}

function walled(): WallShader {
  const shader: WallShader = dressed();
  patchWallShader(shader, LOOK);
  return shader;
}

function added(stage: Stage): readonly string[] {
  const before: ReadonlySet<string> = new Set<string>(whole(dressed()[stage]).split('\n').map((line: string): string => line.trim()));
  return whole(walled()[stage]).split('\n').map((line: string): string => line.trim()).filter((line: string): boolean => !before.has(line));
}

function namesIn(line: string): readonly string[] {
  return line.replaceAll(/\.[a-z]\w*/gi, '').match(/\b[A-Za-z_]\w*/g) ?? [];
}

function declaredIn(source: string, name: string): boolean {
  const main: number = source.indexOf('void main() {');
  const shared: RegExp = new RegExp(`(#define|\\b(uniform|varying|attribute) (${TYPES})) ${name}\\b|\\b(${TYPES}) ${name}\\(`);
  return shared.test(source) || (main >= 0 && new RegExp(`\\b(${TYPES}) ${name}\\b`).test(source.slice(main)));
}

function leftOpen(source: string): number {
  return source.split('{').length - source.split('}').length;
}

function varyingsOf(source: string): ReadonlyMap<string, string> {
  return new Map<string, string>([...source.matchAll(/varying (\w+) (\w+)/g)].map(([, type, name]: RegExpExecArray): [string, string] => [must(name, 'name'), must(type, 'type')]));
}

function unrolled(source: string, lights: number): string {
  const written: string = must(/const unrollLoopPattern = \/(.+)\/g;/.exec(PROGRAM)?.[1], "three's own loop pattern");
  return source.replaceAll('NUM_DIR_LIGHT_SHADOWS', `${lights}`).replace(new RegExp(written, 'g'), (_: string, from: string, to: string, body: string): string =>
    Array.from({ length: Number(to) - Number(from) }, (__: unknown, step: number): string => body.replaceAll(/\[\s*i\s*\]/g, `[ ${Number(from) + step} ]`)).join(''),
  );
}

void test('three.js still moves the point a shadow is read at in the one line the wall changes, after it has the normal', (): void => {
  assert.equal(SHADOWS.split(SHADOW_LINE).length, 2);
  assert.ok(SHADOWS.indexOf('vec3 shadowWorldNormal = transformNormalByInverseViewMatrix(') < SHADOWS.indexOf(SHADOW_LINE));
  assert.ok(SHADOWS.indexOf('vec4 shadowWorldPosition;') < SHADOWS.indexOf(SHADOW_LINE));
  const changed: string = must(clearOfOwnShade(SHADOWS).split('\n').find((line: string): boolean => line.includes('wallRise')), 'the changed line').trim();
  assert.match(changed, /^shadowWorldPosition = worldPosition \+ vec4\( mix\( .+, smoothstep\( 0\.0, [\d.]+, wallRise \) \), 0 \);$/);
});

void test("the changed line survives three.js unrolling its loop, once for every light that throws shadows", (): void => {
  const written: string = unrolled(clearOfOwnShade(), 2);
  const lines: readonly string[] = written.split('\n').filter((line: string): boolean => line.includes('wallRise'));
  assert.equal(lines.length, 2);
  lines.forEach((line: string, light: number): void => {
    assert.ok(line.includes(`directionalLightShadows[ ${light} ].shadowNormalBias`));
    assert.ok(!line.includes('[ i ]'));
  });
});

void test('every name the wall reads is declared above the line that reads it', (): void => {
  for (const stage of STAGES) {
    const source: string = whole(walled()[stage]);
    for (const line of added(stage)) {
      const read: number = source.indexOf(line);
      for (const name of namesIn(line)) {
        if (LANGUAGE.has(name) || (stage === 'vertexShader' && name === 'uv')) continue;
        assert.ok(declaredIn(source.slice(0, read + line.length), name), `${stage} reads ${name} before it is declared: ${line}`);
      }
    }
  }
  assert.ok(PROGRAM.includes("'attribute vec2 uv;'"), 'three.js no longer declares uv for every shader');
});

void test('a name that only another function declares does not count as declared for the main one', (): void => {
  const inside: string = 'float other( vec2 at ) {\nfloat hidden = at.x;\nreturn hidden;\n}\nvoid main() {\nfloat seen = 1.0;';
  assert.deepEqual(['hidden', 'at', 'seen', 'other'].map((name: string): boolean => declaredIn(inside, name)), [false, false, true, true]);
});

void test('the wall declares no name twice', (): void => {
  for (const stage of STAGES) {
    const source: string = whole(walled()[stage]);
    const made: readonly string[] = added(stage).flatMap((line: string): string[] => [...line.matchAll(new RegExp(`\\b(${TYPES}) (\\w+)( =|;)`, 'g'))].map(([, , name]: RegExpExecArray): string => must(name, 'name')));
    assert.ok(made.length > 0);
    for (const name of made) assert.equal(source.match(new RegExp(`\\b(${TYPES}) ${name}\\b`, 'g'))?.length, 1, `${stage}: ${name}`);
  }
});

void test('both halves of the wall shader meet: what the rock colour reads, the rock shape hands over in the same type', (): void => {
  const { vertexShader, fragmentShader }: WallShader = walled();
  const handed: ReadonlyMap<string, string> = varyingsOf(whole(vertexShader));
  const read: ReadonlyMap<string, string> = varyingsOf(whole(fragmentShader));
  for (const [name, type] of read) assert.equal(handed.get(name), type, name);
  for (const name of ['vWallRise', 'vWallCover']) {
    assert.ok(read.has(name));
    assert.match(vertexShader, new RegExp(`\\n${name} = \\w+;`));
  }
});

void test('the lines the wall adds are closed, and no step in them runs backwards', (): void => {
  for (const stage of STAGES) {
    const lines: readonly string[] = added(stage);
    for (const line of lines) assert.equal(line.split('(').length, line.split(')').length, line);
    assert.deepEqual(unsafeGlsl(lines.join('\n')), []);
    assert.equal(leftOpen(walled()[stage]), leftOpen(dressed()[stage]));
  }
});

void test('the mesh carries every value the wall shader asks for, one for each point', (): void => {
  const geometry: BufferGeometry = wallGeometry({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], colors: [1, 1, 1, 1, 1, 1, 1, 1, 1], feet: [0, 0, 1, 0, 0, 0], rises: [0, 0, 1], covers: [0, 0.5, 1], indices: [0, 1, 2] });
  const asked: readonly string[] = [...walled().vertexShader.matchAll(/^attribute float (\w+);/gm)].map(([, name]: RegExpExecArray): string => must(name, 'name'));
  assert.deepEqual(asked, ['wallRise', 'wallCover']);
  for (const name of asked) assert.equal(geometry.getAttribute(name).count, geometry.getAttribute('position').count, name);
});
