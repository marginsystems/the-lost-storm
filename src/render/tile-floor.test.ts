import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import { buildDescent } from '../../sim/world/descent-path.ts';
import type { ShapedFloor } from './floor-stack.ts';
import type { GroundBatches, ShapedBatch } from './ground.ts';
import { groundBatches } from './ground.ts';
import { tileFloorStack } from './tile-floor.ts';

const content: Content = loadContent();
const GROUNDS: readonly string[] = ['mended_ways', 'still_reach', 'under_hall_2'];

function hostOf(id: string): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(id);
  if (zone === undefined) throw new Error(id);
  return zone;
}

function descentOf(id: string): ZoneDef {
  return buildDescent(content, hostOf(id), { zone: id, depth: 5, pins: [], route: { layout: 2, seed: 12345, choices: [] } });
}

function withMetalOutside(zone: ZoneDef): Content {
  const def: SurfaceDef | undefined = content.surfaces.get(zone.outside?.surface ?? '');
  if (def === undefined) throw new Error('no outside surface');
  return { ...content, surfaces: new Map<string, SurfaceDef>([...content.surfaces, [def.id, { ...def, metalness: 1 }]]) };
}

function area(positions: Float32Array, indices: Uint32Array): number {
  const at = (index: number, axis: number): number => positions[(indices[index] ?? 0) * 3 + axis] ?? 0;
  let sum: number = 0;
  for (let i: number = 0; i < indices.length; i += 3) sum += Math.abs((at(i + 1, 0) - at(i, 0)) * (at(i + 2, 2) - at(i, 2)) - (at(i + 2, 0) - at(i, 0)) * (at(i + 1, 2) - at(i, 2))) / 2;
  return sum;
}

type Weights = Map<string, number[]>;

function placeOf(positions: Float32Array, at: number): string {
  return `${(positions[at * 3] ?? 0).toFixed(3)},${(positions[at * 3 + 2] ?? 0).toFixed(3)}`;
}

function weightsOf(positions: Float32Array, weightAt: (at: number) => number): Weights {
  const found: Weights = new Map<string, number[]>();
  for (let at: number = 0; at < positions.length / 3; at += 1) {
    const weight: number = weightAt(at);
    const place: string = placeOf(positions, at);
    if (weight > 0) found.set(place, [...(found.get(place) ?? []), weight]);
  }
  return found;
}

function assertSameWeights(one: Weights, layered: Weights, label: string): void {
  assert.ok(layered.size > 100, label);
  let missed: number = 0;
  for (const [place, weights] of layered) {
    const now: readonly number[] = one.get(place) ?? [];
    if (!weights.every((weight: number): boolean => now.some((value: number): boolean => Math.abs(value - weight) < 1e-4))) missed += 1;
  }
  assert.ok(missed / layered.size < 0.01, `${label}: ${missed} of ${layered.size} corners differ`);
}

void test('every Descent floor is drawn in one pass: no tile fringe and no outside blend is left as a mesh of its own', (): void => {
  for (const id of GROUNDS) {
    const batches: GroundBatches = groundBatches(content, descentOf(id));
    assert.ok(batches.floor !== null, id);
    assert.equal(batches.fringe.size, 0, id);
    assert.equal(batches.overlay.size, 0, id);
    assert.ok(batches.bed.size > 0, id);
    assert.deepEqual([...batches.solid.keys()], batches.floor.blends, id);
  }
});

void test('a floor outside the Descent keeps its layered meshes', (): void => {
  for (const id of ['hall_of_time', 'keepers_gate']) {
    assert.equal(tileFloorStack(content, hostOf(id), 0.8), null, id);
    assert.equal(groundBatches(content, hostOf(id)).floor, null, id);
  }
});

void test('the one floor covers the same ground with the same shade, fringe and blend at each corner as the layered meshes did', (): void => {
  const zone: ZoneDef = descentOf('mended_ways');
  const one: ShapedFloor | null = groundBatches(content, zone).floor;
  const layered: GroundBatches = groundBatches(withMetalOutside(zone), zone);
  assert.ok(one !== null && layered.floor === null);
  const tiles: number = [...layered.solid].filter(([id]: [string, ShapedBatch]): boolean => one.fringes.includes(id)).reduce((sum: number, [, batch]: [string, ShapedBatch]): number => sum + area(batch.positions, batch.indices), 0);
  assert.ok(Math.abs(area(one.positions, one.indices) - tiles) < 1);
  for (const [id, batch] of layered.fringe) {
    const slot: number = one.fringes.indexOf(id);
    assertSameWeights(weightsOf(one.positions, (at: number): number => one.fringeLow[at * 4 + slot] ?? 0), weightsOf(batch.positions, (at: number): number => batch.colors[at * 4 + 3] ?? 0), `fringe ${id}`);
  }
  for (const [id, batch] of layered.overlay) {
    assertSameWeights(weightsOf(one.positions, (at: number): number => one.blendLow[at * 4] ?? 0), weightsOf(batch.positions, (at: number): number => batch.colors[at * 4 + 3] ?? 0), `outside ${id}`);
    assertSameWeights(weightsOf(one.positions, (at: number): number => ((one.blendLow[at * 4] ?? 0) > 0 ? (one.shades[at] ?? 0) * one.blendShade : 0)), weightsOf(batch.positions, (at: number): number => ((batch.colors[at * 4 + 3] ?? 0) > 0 ? (batch.colors[at * 4] ?? 0) : 0)), `outside shade ${id}`);
  }
});
