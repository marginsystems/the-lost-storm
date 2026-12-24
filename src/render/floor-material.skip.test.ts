import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import { must, zoneOf } from '../../test/support.ts';
import type { FloorLayerLook, FloorLayout } from './floor-material.ts';
import { FLOOR_MATERIAL, floorBody } from './floor-material.ts';
import type { ShapedFloor } from './floor-stack.ts';
import { FLOOR_STACK } from './floor-stack.ts';
import { groundBatches } from './ground.ts';
import { isLava } from './lava-liquid.ts';
import { STILL_SHORE } from './still-water.ts';
import { GROUND_EDGE, GROUND_EDGE_SLOPE } from './wet-ground.ts';

interface Reads {
  readonly id: string;
  readonly before: number;
  readonly after: number;
}

interface Pixel {
  readonly x: number;
  readonly z: number;
  readonly cut: number;
  readonly weights: readonly number[];
}

const PINNED: readonly Reads[] = [
  { id: 'under_hall', before: 3.27, after: 2.67 },
  { id: 'under_hall_2', before: 3.28, after: 2.65 },
  { id: 'under_hall_3', before: 3.23, after: 2.61 },
];
const STONE: FloorLayerLook = { tint: '#ffffff', shade: 1, roughness: 1, normalScale: 1, scale: 0.25, glow: null };
const PLAN: FloorLayout = { layers: [STONE, STONE], fringes: [1], blends: [0], fringeOrder: [0], blendOrder: [0], wet: 0.4, tiled: false };
const content: Content = loadContent();
const LAVA: FloorLayerLook = { ...STONE, glow: must([...content.surfaces.values()].find((def: SurfaceDef): boolean => isLava(def.glow)), 'lava').glow };

function random(seed: number): () => number {
  let state: number = seed;
  return (): number => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

function smoothstep(low: number, high: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function part(value: number): number {
  return value - Math.floor(value);
}

function hash(x: number, y: number): number {
  return part(Math.sin(x * 127.1 + y * 311.7) * 43_758.5453);
}

function noise(x: number, y: number): number {
  const i: number = Math.floor(x);
  const j: number = Math.floor(y);
  const u: number = smoothstep(0, 1, x - i);
  const v: number = smoothstep(0, 1, y - j);
  const near: number = hash(i, j) * (1 - u) + hash(i + 1, j) * u;
  const far: number = hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u;
  return near * (1 - v) + far * v;
}

function fbm(x: number, y: number): number {
  return noise(x, y) * 0.62 + noise(x * 2.13 + 17.1, y * 2.13 + 17.1) * 0.38;
}

function cutAt(x: number, z: number): number {
  return GROUND_EDGE.low + (GROUND_EDGE.high - GROUND_EDGE.low) * fbm(x * GROUND_EDGE.scale + 3.7, z * GROUND_EDGE.scale + 3.7);
}

function coverOf(weight: number, cut: number): number {
  return weight < FLOOR_MATERIAL.solidFrom ? weight * smoothstep(cut - GROUND_EDGE.soft, cut + GROUND_EDGE.soft, weight) : 1;
}

function blocksOf(floor: ShapedFloor, share: number, metres: number): readonly (readonly Pixel[])[] {
  const next: () => number = random(7);
  const blocks: Pixel[][] = [];
  const slots: readonly (readonly [Float32Array, number])[] = [
    ...floor.fringeOrder.map((slot: number): readonly [Float32Array, number] => (slot < FLOOR_STACK.lanes ? [floor.fringeLow, slot] : [floor.fringeHigh, slot - FLOOR_STACK.lanes])),
    ...floor.blendOrder.map((slot: number): readonly [Float32Array, number] => (slot < FLOOR_STACK.lanes ? [floor.blendLow, slot] : [floor.blendHigh, slot - FLOOR_STACK.lanes])),
  ];
  for (let triangle: number = 0; triangle < floor.indices.length; triangle += 3) {
    if (next() > share) continue;
    const [a, b, c]: number[] = [0, 1, 2].map((corner: number): number => floor.indices[triangle + corner] ?? 0);
    if (a === undefined || b === undefined || c === undefined) continue;
    const at = (vertex: number, axis: number): number => floor.uvs[vertex * 2 + axis] ?? 0;
    const area: number = (at(b, 0) - at(a, 0)) * (at(c, 1) - at(a, 1)) - (at(c, 0) - at(a, 0)) * (at(b, 1) - at(a, 1));
    if (Math.abs(area) < 1e-6) continue;
    const [r, s]: [number, number] = [next(), next()];
    const [u, v]: [number, number] = r + s > 1 ? [1 - r, 1 - s] : [r, s];
    const x: number = at(a, 0) * (1 - u - v) + at(b, 0) * u + at(c, 0) * v;
    const z: number = at(a, 1) * (1 - u - v) + at(b, 1) * u + at(c, 1) * v;
    blocks.push([[0, 0], [1, 0], [0, 1], [1, 1]].map(([right, down]: number[]): Pixel => {
      const px: number = x + (right ?? 0) * metres;
      const pz: number = z + (down ?? 0) * metres;
      const second: number = ((px - at(a, 0)) * (at(c, 1) - at(a, 1)) - (at(c, 0) - at(a, 0)) * (pz - at(a, 1))) / area;
      const third: number = ((at(b, 0) - at(a, 0)) * (pz - at(a, 1)) - (px - at(a, 0)) * (at(b, 1) - at(a, 1))) / area;
      const weights: number[] = slots.map(([lanes, slot]: readonly [Float32Array, number]): number => {
        const lane = (vertex: number): number => lanes[vertex * FLOOR_STACK.lanes + slot] ?? 0;
        return lane(a) * (1 - second - third) + lane(b) * second + lane(c) * third;
      });
      return { x: px, z: pz, cut: cutAt(px, pz), weights };
    }));
  }
  return blocks;
}

function widths(block: readonly Pixel[], read: (pixel: Pixel) => number): number {
  const [first, right, down]: readonly (number | undefined)[] = block.map(read);
  return Math.abs((right ?? 0) - (first ?? 0)) + Math.abs((down ?? 0) - (first ?? 0));
}

function cutReach(block: readonly Pixel[]): number {
  return (widths(block, (pixel: Pixel): number => pixel.x) + widths(block, (pixel: Pixel): number => pixel.z)) * GROUND_EDGE_SLOPE;
}

function skips(block: readonly Pixel[], pixel: Pixel, slot: number): boolean {
  const weight: number = pixel.weights[slot] ?? 0;
  const reach: number = widths(block, (other: Pixel): number => other.weights[slot] ?? 0) * FLOOR_MATERIAL.blockReach + cutReach(block);
  return weight < FLOOR_MATERIAL.solidFrom && weight + reach <= pixel.cut - GROUND_EDGE.soft;
}

void test('a surface that covers nothing is passed over before its texels are read, with a reach taken outside every loop', (): void => {
  const body: string = floorBody(PLAN);
  for (const [name, lane] of [['floorFringe', 'vFringe'], ['floorBlend', 'vBlend']] as const) {
    const skip: number = body.indexOf(`  if ( part && weight + ( slot < 4 ? ${lane}LowReach[ slot ] : ${lane}HighReach[ slot - 4 ] ) <= cut - ${GROUND_EDGE.soft} ) continue;`);
    const loop: number = body.lastIndexOf('for ( int step', skip);
    assert.ok(skip > 0 && loop > 0, name);
    assert.ok(body.lastIndexOf('float cover =', skip) > loop && body.indexOf(`FloorLayer ${name} = floorLayer(`) > skip, name);
  }
  const cut: number = body.indexOf('float floorCut =');
  const reach: number = body.indexOf(`float floorCutReach = dot( fwidth( vGroundXZ ), vec2( ${GROUND_EDGE_SLOPE} ) );`);
  const lanes: number = body.lastIndexOf('fwidth( v');
  assert.ok(cut > 0 && reach > cut && lanes > reach && body.indexOf('for ( int step') > lanes);
});

void test('lava still cools its crust before a surface is passed over, and a tiled floor reads its relief first as before', (): void => {
  const hot: string = floorBody({ ...PLAN, layers: [STONE, STONE, LAVA] });
  const skip: number = hot.indexOf('<= cut -');
  assert.ok(hot.lastIndexOf('lavaCrust = lava.x > 0.0 ?', skip) > hot.lastIndexOf('float cover =', skip));
  const tiled: string = floorBody({ ...PLAN, tiled: true });
  assert.doesNotMatch(tiled, /Reach|<= cut -/);
  const read: number = tiled.indexOf('FloorLayer floorFringe =');
  assert.ok(read > 0 && tiled.indexOf('share += floorRelief') > read);
});

void test('the shore noise of a lake runs behind a gate, with a margin taken before it and the shape of the shore after it', (): void => {
  const body: string = floorBody({ ...PLAN, layers: [STONE, { ...STONE, still: true }] });
  const gate: number = body.indexOf(`if ( stillNear + stillReach > ${-STILL_SHORE.wander / 2} ) stillWander = groundFbm(`);
  const margin: number = body.indexOf(`float stillReach = dot( fwidth( vGroundXZ ), vec2( ${GROUND_EDGE_SLOPE} ) ) + max( 0.0, fwidth( vFringeLow[ 0 ] ) ) * ${STILL_SHORE.blockReach};`);
  assert.ok(margin > 0 && gate > margin);
  assert.ok(gate < body.indexOf('float stillShape = stillNear + ( stillWander - 0.5 )'));
});

void test('no block of four pixels with water in it leaves the shore noise out of one of them, also where two banks meet', (): void => {
  const next: () => number = random(23);
  const lowest: number = -STILL_SHORE.wander / 2;
  const between = (low: number, high: number): number => low + (high - low) * next();
  let wet: number = 0;
  let missed: number = 0;
  for (let round: number = 0; round < 60_000; round += 1) {
    const [x, z]: readonly [number, number] = [between(0, 200), between(0, 200)];
    const metres: number = between(0.005, 0.3);
    const [ax, az, bx, bz]: readonly [number, number, number, number] = [between(-1, 1), between(-1, 1), between(-1, 1), between(-1, 1)];
    const banks: readonly (readonly [number, number, number])[] = [0, 1].map((): readonly [number, number, number] => [between(0, 0.6), between(-0.1, 0.1), between(-0.1, 0.1)]);
    const block: readonly Pixel[] = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([right = 0, down = 0]: number[]): Pixel => {
      const px: number = x + (ax * right + bx * down) * metres;
      const pz: number = z + (az * right + bz * down) * metres;
      return { x: px, z: pz, cut: cutAt(px, pz), weights: banks.map(([start, across, along]: readonly [number, number, number]): number => start + across * right + along * down) };
    });
    const near = ({ cut, weights }: Pixel): number => Math.max(0, ...weights) - cut - STILL_SHORE.bank;
    if (!block.some((pixel: Pixel): boolean => near(pixel) > lowest)) continue;
    wet += 1;
    const reach: number = cutReach(block) + Math.max(...banks.map((_: unknown, bank: number): number => widths(block, (pixel: Pixel): number => pixel.weights[bank] ?? 0))) * STILL_SHORE.blockReach;
    assert.ok(block.every((pixel: Pixel): boolean => near(pixel) + reach > lowest));
    const slope: number = widths(block, near) * STILL_SHORE.blockReach;
    if (block.some((pixel: Pixel): boolean => near(pixel) + slope <= lowest)) missed += 1;
  }
  assert.ok(wet > 10_000);
  assert.ok(missed > 0);
});

void test('the edge noise of a floor never climbs faster than the slope its margin is made from', (): void => {
  const next: () => number = random(31);
  let steepest: number = 0;
  for (let round: number = 0; round < 60_000; round += 1) {
    const [x, z, across, along]: number[] = [next() * 200, next() * 200, (next() - 0.5) * 0.4, (next() - 0.5) * 0.4];
    if (x === undefined || z === undefined || across === undefined || along === undefined) continue;
    steepest = Math.max(steepest, Math.abs(cutAt(x + across, z + along) - cutAt(x, z)) / (Math.abs(across) + Math.abs(along)));
  }
  assert.ok(steepest < GROUND_EDGE_SLOPE && steepest > GROUND_EDGE_SLOPE / 3, `${steepest}`);
});

void test('the floor mixed without the surfaces passed over is the very same floor', (): void => {
  const floor: ShapedFloor = must(groundBatches(content, zoneOf(content, 'under_hall')).floor, 'floor');
  let passed: number = 0;
  for (const block of blocksOf(floor, 0.05, 0.014)) {
    const next: () => number = random(11);
    const pixel: Pixel = must(block[0], 'pixel');
    const laid: readonly number[] = pixel.weights.map(next);
    const mixed = (without: boolean): number =>
      pixel.weights.reduce((sum: number, weight: number, slot: number): number => {
        if (weight <= FLOOR_MATERIAL.least) return sum;
        if (without && skips(block, pixel, slot)) {
          passed += 1;
          return sum;
        }
        const cover: number = coverOf(weight, pixel.cut);
        return sum * (1 - cover) + (laid[slot] ?? 0) * cover;
      }, 0.5);
    assert.equal(mixed(true), mixed(false));
  }
  assert.ok(passed > 1000);
});

void test('no block of four pixels with a covered pixel in it passes that surface over, so every read keeps its neighbours', (): void => {
  const floor: ShapedFloor = must(groundBatches(content, zoneOf(content, 'under_hall')).floor, 'floor');
  for (const metres of [0.01, 0.03, 0.12, 0.3]) {
    let covered: number = 0;
    for (const block of blocksOf(floor, 0.06, metres)) {
      for (const slot of (block[0]?.weights ?? []).keys()) {
        if (!block.some((pixel: Pixel): boolean => coverOf(pixel.weights[slot] ?? 0, pixel.cut) > 0)) continue;
        covered += 1;
        assert.ok(block.every((pixel: Pixel): boolean => !skips(block, pixel, slot)), `${metres} m`);
      }
    }
    assert.ok(covered > 1000);
  }
});

void test('a cave floor reads close to a fifth fewer surfaces in each pixel', (): void => {
  for (const { id, before, after } of PINNED) {
    const zone: ZoneDef = zoneOf(content, id);
    const blocks: readonly (readonly Pixel[])[] = blocksOf(must(groundBatches(content, zone).floor, id), 0.12, 0.014);
    let was: number = 0;
    let now: number = 0;
    for (const block of blocks) {
      const pixel: Pixel = must(block[0], 'pixel');
      const laid: readonly number[] = [...pixel.weights.keys()].filter((slot: number): boolean => (pixel.weights[slot] ?? 0) > FLOOR_MATERIAL.least);
      was += 1 + laid.length;
      now += 1 + laid.filter((slot: number): boolean => !skips(block, pixel, slot)).length;
    }
    assert.ok(Math.abs(was / blocks.length - before) < 0.02, `${id}: ${was / blocks.length} before`);
    assert.ok(Math.abs(now / blocks.length - after) < 0.02, `${id}: ${now / blocks.length} after`);
  }
});
