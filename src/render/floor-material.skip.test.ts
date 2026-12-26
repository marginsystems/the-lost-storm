import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SurfaceDef } from '../../sim/content/types.ts';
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
  readonly laid: number;
  readonly read: number;
}

interface Pixel {
  readonly x: number;
  readonly z: number;
  readonly cut: number;
  readonly weights: readonly number[];
}

const PINNED: readonly Reads[] = [
  { id: 'hideout', laid: 3.00, read: 2.01 },
  { id: 'under_hall', laid: 3.25, read: 2.11 },
  { id: 'under_hall_2', laid: 3.27, read: 2.1 },
  { id: 'under_hall_3', laid: 3.23, read: 2.07 },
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

interface Laid {
  readonly slot: number;
  readonly shown: number;
}

const BASE: number = -1;

function fromTheTop(pixel: Pixel): readonly Laid[] {
  const seen: Laid[] = [];
  let left: number = 1;
  for (let slot: number = pixel.weights.length - 1; slot >= 0; slot -= 1) {
    const weight: number = pixel.weights[slot] ?? 0;
    const shown: number = weight <= FLOOR_MATERIAL.least ? 0 : left * coverOf(weight, pixel.cut);
    if (shown <= FLOOR_MATERIAL.faint) continue;
    seen.push({ slot, shown });
    left -= shown;
  }
  return left > FLOOR_MATERIAL.faint ? [...seen, { slot: BASE, shown: left }] : seen.map(({ slot, shown }: Laid): Laid => ({ slot, shown: shown / (1 - left) }));
}

void test('the surfaces are laid from the top one down, and one too faint to see is passed over before its texels are read', (): void => {
  const body: string = floorBody(PLAN);
  for (const name of ['floorBlend', 'floorFringe']) {
    const read: number = body.indexOf(`FloorLayer ${name} = floorLayer(`);
    const faint: number = body.lastIndexOf(`  if ( shown <= ${FLOOR_MATERIAL.faint} ) continue;`, read);
    const loop: number = body.lastIndexOf('for ( int step = 0; step >= 0; step -- )', read);
    assert.ok(loop > 0 && body.lastIndexOf('float cover =', faint) > loop && faint > loop && read > faint, name);
  }
  assert.ok(body.indexOf('FloorLayer floorBlend =') < body.indexOf('FloorLayer floorFringe ='));
  assert.ok(body.indexOf('FloorLayer floorFringe =') < body.indexOf('FloorLayer floorBase ='));
  assert.ok(body.lastIndexOf(`if ( floorLeft > ${FLOOR_MATERIAL.faint} ) {`, body.indexOf('FloorLayer floorBase =')) > body.indexOf('FloorLayer floorFringe ='));
});

void test('a tiled floor reads its relief before it knows its cover, and one with lava never skips the crust it cools', (): void => {
  const tiled: string = floorBody({ ...PLAN, tiled: true });
  const read: number = tiled.indexOf('FloorLayer floorFringe =');
  assert.ok(tiled.lastIndexOf(`  if ( floorLeft * weight <= ${FLOOR_MATERIAL.faint} ) continue;`, read) > tiled.indexOf('FloorLayer floorBlend ='));
  assert.ok(tiled.indexOf('share += floorRelief', read) > read);
  for (const hot of [floorBody({ ...PLAN, layers: [STONE, STONE, LAVA] }), floorBody({ ...PLAN, layers: [STONE, STONE, LAVA], tiled: true })]) {
    assert.ok(!hot.includes('floorLeft * weight <='));
    const faint: number = hot.indexOf('if ( shown <=');
    assert.ok(hot.lastIndexOf('else lavaBare *= 1.0 - cover;', faint) > hot.lastIndexOf('float cover =', faint));
  }
});

interface CrustSlot {
  readonly crust: boolean;
  readonly weight: number;
  readonly cover: number;
}

void test('the crust of a lava floor cools the same from the top down as it did from the bottom up', (): void => {
  const next: () => number = random(41);
  for (let round: number = 0; round < 20_000; round += 1) {
    const slots: readonly CrustSlot[] = Array.from({ length: 6 }, (): CrustSlot => {
      const weight: number = next();
      return { crust: next() < 0.4, weight, cover: weight * next() };
    });
    const ground: number = next() < 0.5 ? 1 : 0;
    const up: number = slots.reduce((laid: number, { crust, weight, cover }: CrustSlot): number => (crust ? Math.max(laid, weight) : laid * (1 - cover)), ground);
    let bare: number = 1;
    let down: number = 0;
    for (const { crust, weight, cover } of slots.toReversed()) {
      if (crust) down = Math.max(down, weight * bare);
      else bare *= 1 - cover;
    }
    assert.ok(Math.abs(Math.max(down, ground * bare) - up) < 1e-9);
  }
});

void test('the shore noise of a lake runs behind a gate, with a margin taken before it and the shape of the shore after it', (): void => {
  const body: string = floorBody({ ...PLAN, layers: [STONE, { ...STONE, still: true }] });
  assert.ok(!body.includes('max( vBlendLow, vBlendHigh )'));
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

void test('a floor laid from the top down is the floor laid from the bottom up, within the share too faint to see', (): void => {
  const floor: ShapedFloor = must(groundBatches(content, zoneOf(content, 'under_hall')).floor, 'floor');
  let widest: number = 0;
  for (const block of blocksOf(floor, 0.05, 0.014)) {
    const next: () => number = random(11);
    const pixel: Pixel = must(block[0], 'pixel');
    const ground: number = next();
    const looks: readonly number[] = pixel.weights.map(next);
    const up: number = pixel.weights.reduce((sum: number, weight: number, slot: number): number => {
      const cover: number = weight <= FLOOR_MATERIAL.least ? 0 : coverOf(weight, pixel.cut);
      return sum * (1 - cover) + (looks[slot] ?? 0) * cover;
    }, ground);
    const laid: readonly Laid[] = fromTheTop(pixel);
    const down: number = laid.reduce((sum: number, { slot, shown }: Laid): number => sum + (slot === BASE ? ground : (looks[slot] ?? 0)) * shown, 0);
    assert.ok(Math.abs(laid.reduce((sum: number, { shown }: Laid): number => sum + shown, 0) - 1) < 1e-9);
    widest = Math.max(widest, Math.abs(down - up));
  }
  assert.ok(widest < FLOOR_MATERIAL.faint * 3, `${widest}`);
});

void test('a layered floor reads only the surfaces a pixel shows, about two of the three that lie on it', (): void => {
  for (const { id, laid, read } of PINNED) {
    const blocks: readonly (readonly Pixel[])[] = blocksOf(must(groundBatches(content, zoneOf(content, id)).floor, id), 0.12, 0.014);
    let lying: number = 0;
    let seen: number = 0;
    for (const block of blocks) {
      const pixel: Pixel = must(block[0], 'pixel');
      lying += 1 + pixel.weights.filter((weight: number): boolean => weight > FLOOR_MATERIAL.least).length;
      seen += fromTheTop(pixel).length;
    }
    assert.ok(Math.abs(lying / blocks.length - laid) < 0.02, `${id}: ${lying / blocks.length} lie`);
    assert.ok(Math.abs(seen / blocks.length - read) < 0.02, `${id}: ${seen / blocks.length} read`);
  }
});

void test('the plain path skips edge noise only when every layer would continue before sampling', (): void => {
  for (const tiled of [false, true]) {
    const body: string = floorBody({ ...PLAN, tiled });
    const guard: number = body.indexOf(`max( max( vBlendLow, vBlendHigh ), max( vFringeLow, vFringeHigh ) ), vec4( ${FLOOR_MATERIAL.least} )`);
    const cut: number = body.indexOf('float floorCut =');
    assert.ok(guard > 0 && cut > guard && cut < body.indexOf('FloorLayer floorBlend ='));
    assert.ok(body.includes(`if ( weight <= ${FLOOR_MATERIAL.least} ) continue;`));
    assert.ok(body.includes(`}\n}\nif ( floorLeft > ${FLOOR_MATERIAL.faint} ) {`));
    const hot: string = floorBody({ ...PLAN, tiled, layers: [STONE, STONE, LAVA] });
    assert.ok(!hot.includes('max( vBlendLow, vBlendHigh )'));
    assert.ok(hot.indexOf('float floorCut =') < hot.indexOf('vec3 lavaPool ='));
  }
});
