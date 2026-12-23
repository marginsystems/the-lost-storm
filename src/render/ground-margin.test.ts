import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { Batch } from './ground.ts';
import type { GroundMargin } from './ground-margin.ts';
import { groundMargin, NO_MARGIN } from './ground-margin.ts';
import { coverOf } from './ground-sink.ts';
import type { Field } from './ground-terrain.ts';
import { buildTerrainGround, drawnGround, fieldHeight, GROUND_TERRAIN, groundField, sampleAt, terrainReach } from './ground-terrain.ts';
import type { TerrainSight } from './terrain-sight.ts';
import { createTerrainSight } from './terrain-sight.ts';

const PLAN = { tiles: 60, low: '2', high: '9', gap: 4, far: 20, span: 20 } as const;
const SAME: number = 1e-4;

const content: Content = loadContent();

function zoneOf(id: string): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(id);
  assert.ok(zone !== undefined, id);
  return zone;
}

function hall(column: number, row: number, level: string = PLAN.low): ZoneDef {
  const base: ZoneDef = zoneOf('ledger_hall_2');
  assert.ok(base.terrain !== null);
  const mark: string | undefined = Object.keys(base.floors)[0];
  assert.ok(mark !== undefined);
  const inside = (c: number, r: number): boolean => c >= column && c < column + PLAN.span && r >= row && r < row + PLAN.span;
  const draw = (floor: string, rock: string): string[] => Array.from({ length: PLAN.tiles }, (_: unknown, r: number): string => Array.from({ length: PLAN.tiles }, (__: unknown, c: number): string => (inside(c, r) ? floor : rock)).join(''));
  return { ...base, tiles: draw(mark, ' '), terrain: { ...base.terrain, levels: draw(PLAN.low, level) }, props: [] };
}

function groundVertices(zone: ZoneDef): number[] {
  const batch: Batch = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  buildTerrainGround(zone, { batchFor: (): Batch => batch });
  return batch.positions;
}

void test('ground is drawn past the border only where a path runs close to it', (): void => {
  const zone: ZoneDef = hall(PLAN.far, PLAN.gap);
  const reach: number = terrainReach(zone);
  assert.deepEqual(groundMargin(zone, reach), { ...NO_MARGIN, top: reach - PLAN.gap });
  const corner: number = PLAN.tiles - PLAN.gap - PLAN.span;
  const past: number = reach - PLAN.gap;
  assert.deepEqual(groundMargin(hall(corner, corner), reach), { ...NO_MARGIN, right: past, bottom: past });
});

void test('an arena stays an island in the mist, and the Hideout ends at its barrier', (): void => {
  for (const id of ['still_heart', 'the_search', 'hideout']) {
    const zone: ZoneDef = zoneOf(id);
    assert.deepEqual(groundMargin(zone, terrainReach(zone)), NO_MARGIN, id);
  }
});

void test('low rock behind a path near the border stands whole, and the ground fades out past the border', (): void => {
  const zone: ZoneDef = hall(PLAN.far, PLAN.gap);
  const field: Field = groundField(zone);
  const middle: number = (PLAN.far + PLAN.span / 2) * zone.cellSize;
  const edge: number = PLAN.gap * zone.cellSize;
  for (let z: number = 0; z < edge; z += GROUND_TERRAIN.step) {
    assert.equal(coverOf(field, sampleAt(field, middle, z)), 1, `at ${z}`);
    assert.ok(Math.abs(fieldHeight(field, middle, z) - drawnGround(zone, middle, z)) < SAME, `at ${z}`);
  }
  assert.equal(coverOf(field, sampleAt(field, middle, edge - GROUND_TERRAIN.backdropReach)), 0);
  const depths: number[] = groundVertices(zone).filter((_: number, index: number): boolean => index % 3 === 2);
  const furthest: number = depths.reduce((least: number, z: number): number => Math.min(least, z), Number.POSITIVE_INFINITY);
  assert.ok(Math.abs(furthest - (edge - GROUND_TERRAIN.backdropReach)) < 1, `ends at ${furthest}`);
});

void test('the path keeps its height and its place on a map drawn past its border', (): void => {
  const zone: ZoneDef = hall(PLAN.gap, PLAN.gap);
  const field: Field = groundField(zone);
  const margin: GroundMargin = field.margin;
  assert.ok(margin.left > 0 && margin.top > 0);
  for (let step: number = 1; step < PLAN.span * zone.cellSize; step += 1) {
    const at: number = PLAN.gap * zone.cellSize + step;
    assert.equal(field.floor[sampleAt(field, at, at)], 1);
    assert.ok(Math.abs(fieldHeight(field, at, at) - drawnGround(zone, at, at)) < SAME);
  }
});

void test('tall rock past the near borders never rises above the path, so it cannot cover the hero', (): void => {
  const corner: number = PLAN.tiles - PLAN.gap - PLAN.span;
  const zone: ZoneDef = hall(corner, corner, PLAN.high);
  const field: Field = groundField(zone);
  const size: number = PLAN.tiles * zone.cellSize;
  const middle: number = (corner + PLAN.span / 2) * zone.cellSize;
  const path: number = drawnGround(zone, middle, middle);
  for (let past: number = 0; past < (terrainReach(zone) - PLAN.gap) * zone.cellSize; past += GROUND_TERRAIN.step) {
    assert.ok(fieldHeight(field, size + past, middle) <= path + GROUND_TERRAIN.bump, `right ${past}`);
    assert.ok(fieldHeight(field, middle, size + past) <= path + GROUND_TERRAIN.bump, `below ${past}`);
  }
});

void test('a click and the hero sight read the ground past the border as it is drawn', (): void => {
  const zone: ZoneDef = hall(PLAN.far, PLAN.gap);
  const sight: TerrainSight | null = createTerrainSight(zone);
  assert.ok(sight !== null);
  const field: Field = groundField(zone);
  const middle: number = (PLAN.far + PLAN.span / 2) * zone.cellSize;
  for (const z of [-0.3, -4.1, -9.7]) {
    const drawn: number | null = sight.drawnHeight(middle, z);
    assert.ok(drawn !== null, `at ${z}`);
    assert.ok(Math.abs(drawn - fieldHeight(field, middle, z)) < SAME, `at ${z}`);
  }
  assert.equal(sight.drawnHeight(middle, PLAN.gap * zone.cellSize - GROUND_TERRAIN.backdropReach - zone.cellSize), null);
});
