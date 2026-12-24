import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { CUTAWAY, cutawayChunk, patchCutawayShader } from './prop-cutaway.ts';

const chunk: string = cutawayChunk();
const lines: readonly string[] = chunk.split('\n');
const OPEN: string = 'if ( cutFront * cutHigh * uCutLevel * ( 1.000 - uCutKeep ) > 0.0 ) {';
const opens: number = lines.indexOf(OPEN);

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

function smoothstep(low: number, high: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

void test('a shut window costs two steps: the outline, the cut and both shades run only where the window has strength', (): void => {
  assert.equal(opens, 2);
  assert.doesNotMatch(lines.slice(0, opens).join('\n'), /cutOutline|discard|gl_FragColor/);
  const inside: string = lines.slice(opens + 1, -1).join('\n');
  assert.equal(count(inside, 'cutOutline( '), 2);
  assert.equal(count(inside, 'discard;'), 1);
  assert.equal(count(inside, 'gl_FragColor.rgb *='), 1);
  assert.equal(count(inside, 'gl_FragColor.rgb = mix('), 1);
  assert.equal(lines.at(-1), '}');
  assert.equal(count(chunk, '{'), count(chunk, '}'));
});

void test('a pixel with no strength was kept with its own colour before the branch, for every outline the noise can draw', (): void => {
  for (let noise: number = 0; noise <= 1; noise += 0.01) {
    const line: number = CUTAWAY.open + (noise - 0.5) * CUTAWAY.noiseDepth;
    assert.equal(Math.min(1, Math.max(0, (0 - line) / CUTAWAY.band + 0.5)), 0);
    assert.equal(smoothstep(line - CUTAWAY.soft, line, 0), 0);
  }
});

void test('nothing inside the branch needs its neighbours, and every name in it is declared before it is read', (): void => {
  const shader: { fragmentShader: string; uniforms: Record<string, { value: unknown }> } = { fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchCutawayShader(shader);
  assert.deepEqual(unsafeGlsl(shader.fragmentShader), []);
  assert.doesNotMatch(chunk, /texture|dFdx|dFdy|fwidth/);
  for (const name of new Set<string>(chunk.match(/\bcut[A-Z]\w*/g) ?? [])) {
    if (name === 'cutOutline') continue;
    const made: number = chunk.search(new RegExp(`(?:float|vec2|uvec2|uint) ${name} =`));
    assert.ok(made >= 0 && made < chunk.search(new RegExp(`\\b${name}\\b(?! =)`)), name);
  }
});
