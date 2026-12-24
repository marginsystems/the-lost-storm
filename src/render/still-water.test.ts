import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderChunk, ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import { floorCells, isFloorCell, tileAtCell } from '../../sim/nav/layout.ts';
import { tileHeight } from '../../sim/nav/terrain.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import { threeSource } from '../../test/three-source-support.ts';
import type { FloorLayerLook, FloorLayout } from './floor-material.ts';
import { floorProgramKey, patchFloorShader } from './floor-material.ts';
import { GROUND_FILM } from './ground-film.ts';
import { fringeShare } from './ground-spill.ts';
import { GROUND_TERRAIN } from './ground-terrain.ts';
import { STILL_ANCHOR, STILL_GRAZE, STILL_MIRROR, STILL_MOTION, STILL_SHORE, STILL_STEP_SLOTS, STILL_STEPS, STILL_UNIFORMS, stillBody, stillHead, stillNormal, stillShine } from './still-water.ts';
import { GROUND_EDGE } from './wet-ground.ts';
import { patchZoneLightShader } from './zone-light-bake.ts';

interface Shader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, IUniform>;
}

interface Spot {
  readonly column: number;
  readonly row: number;
}

const content: Content = loadContent();
const DRY: FloorLayerLook = { tint: '#ffffff', shade: 1, roughness: 1, normalScale: 1, scale: 0.25, glow: null };
const LAKE: FloorLayerLook = { ...DRY, still: true };
const CHUNKS: ReadonlyMap<string, string> = new Map<string, string>(Object.entries(ShaderChunk));
const TYPES: string = 'float|int|bool|vec2|vec3|vec4|mat2|mat3|mat4|ReflectedLight|PhysicalMaterial|HemisphereLight';
const LANGUAGE: ReadonlySet<string> = new Set<string>(
  'void float int vec2 vec3 vec4 uniform if for return continue endif NUM_HEMI_LIGHTS mix smoothstep fract floor cos exp abs max min dot length normalize fwidth dFdx dFdy'.split(' '),
);

function layout(layers: readonly FloorLayerLook[], fringes: readonly number[]): FloorLayout {
  return { layers, fringes, blends: [0], fringeOrder: fringes.map((_: number, slot: number): number => slot), blendOrder: [0], wet: 0.65, tiled: false };
}

function whole(source: string): string {
  return source.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_: string, name: string): string => whole(must(CHUNKS.get(name), name)));
}

function floorShader(plan: FloorLayout): Shader {
  const shader: Shader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchFloorShader(shader, plan);
  patchZoneLightShader(shader);
  return shader;
}

function water(slot: number): readonly string[] {
  return [...stillHead(), ...stillBody({ layers: [1], fringes: [slot] }), ...stillNormal().split('\n'), ...stillShine().split('\n')].filter((line: string): boolean => line !== STILL_ANCHOR);
}

function reachOf(cut: number): number {
  let distance: number = 0;
  while (fringeShare(distance, GROUND_TERRAIN.fringeReach, 0) > cut) distance += 0.01;
  return distance;
}

function lakes(): readonly SurfaceDef[] {
  return [...content.surfaces.values()].filter((surface: SurfaceDef): boolean => surface.still === true);
}

function stands(zone: ZoneDef, column: number, row: number): boolean {
  return content.surfaces.get(zone.floors[tileAtCell(zone, column, row)] ?? '')?.still === true;
}

void test('water stands only on a floor with a still surface, and every other floor keeps its shader and its key', (): void => {
  const dry: FloorLayout = layout([DRY, DRY], [1]);
  const lake: FloorLayout = layout([DRY, LAKE], [1]);
  assert.doesNotMatch(floorShader(dry).fragmentShader, /still/i);
  assert.doesNotMatch(floorProgramKey(dry), /still/);
  assert.match(floorShader(lake).fragmentShader, /float stillShape/);
  assert.notEqual(floorProgramKey(lake), floorProgramKey(dry));
  assert.notEqual(floorProgramKey(lake), floorProgramKey(layout([LAKE, DRY], [0])));
  assert.equal(floorShader(lake).vertexShader, floorShader(dry).vertexShader);
});

void test('the water follows its own layer and the slot its edge is kept in, in the low lane and in the high one', (): void => {
  assert.ok(stillBody({ layers: [1], fringes: [3] }).includes('stillShare = max( stillShare, vFringeLow[ 3 ] );'));
  assert.ok(stillBody({ layers: [1], fringes: [4] }).includes('stillShare = max( stillShare, vFringeHigh[ 0 ] );'));
  assert.equal(stillBody({ layers: [2, 5], fringes: [] })[0], 'float stillShare = ( abs( vFloorSolid - 2.0 ) < 0.5 || abs( vFloorSolid - 5.0 ) < 0.5 ) ? 1.0 : 0.0;');
});

void test('each part of the water runs after what it reads: the floor is mixed, then the water lies on it, then the light falls, then it shines', (): void => {
  const source: string = whole(floorShader(layout([DRY, LAKE], [1])).fragmentShader);
  const order: readonly number[] = [
    'float floorCut =', 'floorAlbedo = mix( floorAlbedo, floorBlend.albedo, cover );', 'float stillShape =', 'diffuseColor.rgb *= floorAlbedo * vFloorShade;', 'float roughnessFactor = floorRough;',
    'normal = normalize( tbn * floorNormal );', 'float stillLip =', 'vec3 totalDiffuse =', 'vec3 outgoingLight =', 'vec3 stillLight =', 'outgoingLight += stillMirror * stillCover;', 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
  ].map((part: string): number => source.indexOf(part));
  assert.ok(order.every((at: number): boolean => at >= 0), order.join(' '));
  assert.deepEqual(order.toSorted((a: number, b: number): number => a - b), order);
});

void test('three.js still writes the light of the floor in the one place the shine is laid before', (): void => {
  const physical: string = threeSource('renderers', 'shaders', 'ShaderLib', 'meshphysical.glsl.js');
  assert.equal(physical.split(STILL_ANCHOR).length, 2);
  assert.ok(physical.indexOf('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;') < physical.indexOf(STILL_ANCHOR));
  assert.ok(threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_physical_fragment.glsl.js').includes('material.diffuseContribution ='));
});

void test('every name the water reads is declared above the line that reads it, and none is declared twice', (): void => {
  const source: string = whole(floorShader(layout([DRY, LAKE], [1])).fragmentShader);
  for (const line of water(0).map((entry: string): string => entry.trim())) {
    const read: number = source.indexOf(line);
    assert.ok(read >= 0, line);
    const above: string = source.slice(0, read + line.length);
    for (const name of line.replaceAll(/\.[a-z]\w*/gi, '').match(/\b[A-Za-z_]\w*/g) ?? []) {
      if (!LANGUAGE.has(name)) assert.match(above, new RegExp(`\\b(${TYPES}) ${name}\\b`), `${name} in: ${line}`);
    }
  }
  const main: string = source.slice(source.indexOf('void main() {'));
  for (const [, , name] of main.matchAll(new RegExp(`\\b(${TYPES}) (still\\w+) =`, 'g'))) assert.equal(main.match(new RegExp(`\\b(${TYPES}) ${must(name, 'name')}\\b`, 'g'))?.length, 1, name);
});

void test('the lines of the water are closed, no step in them runs backwards, and the derivatives stay outside the branch', (): void => {
  const lines: readonly string[] = water(0);
  for (const line of lines) assert.equal(line.split('(').length, line.split(')').length, line);
  assert.equal(lines.join('').split('{').length, lines.join('').split('}').length);
  assert.deepEqual(unsafeGlsl(lines.join('\n')), []);
  const body: readonly string[] = stillBody({ layers: [1], fringes: [0] });
  const branch: number = body.indexOf('if ( stillCover > 0.0 ) {');
  assert.ok(branch > 0);
  assert.doesNotMatch(body.slice(branch).join('\n'), /fwidth|dFdx|dFdy|texture/);
});

void test('the steps the shader reads are the slots the footfall writes', (): void => {
  assert.equal(STILL_UNIFORMS['uStillSteps']?.value, STILL_STEP_SLOTS);
  assert.equal(STILL_STEP_SLOTS.length, STILL_STEPS.most);
  assert.ok(stillHead().includes(`uniform vec4 uStillSteps[ ${STILL_STEPS.most} ];`));
});

void test('a lake is whole over its own tiles, and there is none where the floor holds no trace of it', (): void => {
  assert.ok(1 - GROUND_EDGE.high - STILL_SHORE.bank - STILL_SHORE.wander / 2 > STILL_SHORE.edgeSoft);
  assert.ok(-GROUND_EDGE.low - STILL_SHORE.bank + STILL_SHORE.wander / 2 < 0);
});

void test('the shore lies inside the reach of the mud round the lake, so a wet bank always runs between water and path', (): void => {
  const mean: number = (GROUND_EDGE.low + GROUND_EDGE.high) / 2;
  const shore: number = reachOf(mean + STILL_SHORE.bank);
  assert.ok(shore > 0.7 && shore < 1.2, String(shore));
  assert.ok(reachOf(mean) - shore > 0.2);
});

void test('water sinks from a shallow edge into the dark, takes the warm part of the light first, and never goes black', (): void => {
  const { shallowRgb, deepRgb, bodyRgb }: typeof STILL_SHORE = STILL_SHORE;
  shallowRgb.forEach((part: number, at: number): void => { assert.ok(part > must(deepRgb[at], 'deep') * 1.5); });
  for (const [red, green, blue] of [shallowRgb, deepRgb, bodyRgb]) assert.ok(red < green && green <= blue && red > 0);
  assert.ok(Math.max(...bodyRgb) < 0.05);
  assert.ok(STILL_SHORE.deepFrom < STILL_SHORE.deepTo && STILL_SHORE.deepTo < 1);
});

void test('a lake is wide, so it never shines brighter than a puddle and gives back less of the open air', (): void => {
  for (const part of ['mirrorLeast', 'mirror', 'mirrorMost', 'skyMost', 'litMost'] as const) assert.equal(STILL_MIRROR[part], GROUND_FILM[part], part);
  for (const part of ['skyLeast', 'sky'] as const) assert.ok(STILL_MIRROR[part] > 0 && STILL_MIRROR[part] < GROUND_FILM[part], part);
});

void test('the water under the eye is darker than the water far off, and still gives some light back', (): void => {
  assert.ok(STILL_GRAZE.from < STILL_GRAZE.to && STILL_GRAZE.to <= 1);
  assert.ok(STILL_GRAZE.least > 0 && STILL_GRAZE.least < 1);
});

void test('a drop falls where its ring has died before it meets the edge of its cell', (): void => {
  assert.ok(STILL_MOTION.dripInset * STILL_MOTION.dripCell > STILL_MOTION.dripReach);
  assert.ok(STILL_MOTION.dripFade < STILL_MOTION.dripInset);
});

void test('every lake lies level with the floor round it, so its water never climbs a stair', (): void => {
  assert.deepEqual(lakes().map((surface: SurfaceDef): string => surface.id), ['cave_water']);
  const found: Set<string> = new Set<string>();
  for (const zone of content.zones.values()) {
    const half: number = zone.cellSize / 2;
    const heightOf = (column: number, row: number): number => tileHeight(zone, column, row, column * zone.cellSize + half, row * zone.cellSize + half);
    for (const cell of floorCells(zone)) {
      if (!stands(zone, cell.column, cell.row)) continue;
      found.add(zone.id);
      const near: number = Math.ceil(GROUND_TERRAIN.fringeReach / zone.cellSize);
      const steps: readonly number[] = Array.from({ length: near * 2 + 1 }, (_: unknown, at: number): number => at - near);
      const round: readonly Spot[] = steps.flatMap((dr: number): Spot[] => steps.map((dc: number): Spot => ({ column: cell.column + dc, row: cell.row + dr })));
      for (const { column, row } of round) if (isFloorCell(zone, column, row)) assert.equal(heightOf(column, row), heightOf(cell.column, cell.row), `${zone.id} ${column} ${row}`);
    }
  }
  assert.deepEqual([...found].toSorted(), ['under_hall', 'under_hall_2', 'under_hall_3']);
});
