import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { isFloorCell } from '../../sim/nav/layout.ts';
import { floorAt } from '../../sim/nav/terrain.ts';
import type { EndPlace } from './ground-sink.ts';
import { borderRise, coverAt, coverOf, dropOf, facingShare, farKeep, GROUND_SINK, outwardFacing, standShare, sunkHeight } from './ground-sink.ts';
import type { Batch } from './ground.ts';
import type { Field, GroundLayer } from './ground-terrain.ts';
import type { SampleGrid } from './sample-reach.ts';
import { buildTerrainGround, fieldHeight, GROUND_TERRAIN, groundField, sunkBy } from './ground-terrain.ts';
import { liftAt } from './terrain-lift.ts';
import type { StaticPlacement } from './zone-placements.ts';
import { staticPlacements } from './zone-placements.ts';

const SETTLE = { foot: 0.3, hang: 0.05 } as const;

const content: Content = loadContent();

function zoneOf(id: string): ZoneDef {
  const zone: ZoneDef | undefined = content.zones.get(id);
  if (zone === undefined) throw new Error(`missing ${id}`);
  return zone;
}

function emptyBatch(): Batch {
  return { positions: [], normals: [], uvs: [], colors: [], indices: [] };
}

function layersOf(zone: ZoneDef): Map<GroundLayer, Batch[]> {
  const made: Map<string, Batch> = new Map<string, Batch>();
  const layers: Map<GroundLayer, Batch[]> = new Map<GroundLayer, Batch[]>();
  buildTerrainGround(zone, {
    batchFor(surface: string, layer: GroundLayer): Batch {
      const known: Batch | undefined = made.get(`${layer}:${surface}`);
      if (known !== undefined) return known;
      const batch: Batch = emptyBatch();
      made.set(`${layer}:${surface}`, batch);
      layers.set(layer, [...(layers.get(layer) ?? []), batch]);
      return batch;
    },
  });
  return layers;
}

void test('ground beside the path stands whole and the ground at the very end is gone', (): void => {
  for (let x: number = 0; x < 40; x += 1.7) {
    assert.equal(standShare(0.5, GROUND_SINK.hold, x, 3), 1);
    assert.equal(standShare(GROUND_SINK.width, 12, x, 3), 1);
    assert.equal(standShare(0, 12, x, 3), 0);
  }
  assert.equal(coverAt(1), 1);
  assert.equal(coverAt(0), 0);
});

function endPlace(toEnd: number, share: number, facing: number, keep: number = 0): EndPlace {
  return { path: 4, toEnd, share, facing, keep };
}

void test('a high rock comes down to the path before it sinks, and one below the path is never lifted', (): void => {
  assert.equal(sunkHeight(30, endPlace(GROUND_SINK.width, 1, 1)), 30);
  assert.equal(sunkHeight(30, endPlace(0, 0, 1)), 4 - GROUND_SINK.nearDepth);
  assert.equal(sunkHeight(30, endPlace(0, 0, 0)), 4 - GROUND_SINK.farDepth);
  for (let share: number = 0; share <= 1; share += 0.05) assert.ok(sunkHeight(1, endPlace(share * GROUND_SINK.width, share, 0.5)) <= 1);
});

void test('tall rock behind the hero stays up to hide the end, tall rock in front of the hero and low rock do not', (): void => {
  assert.equal(farKeep(GROUND_SINK.tallRise, 0), 1);
  assert.equal(farKeep(GROUND_SINK.tallRise, 1), 0);
  assert.equal(farKeep(GROUND_SINK.lowRise, 0), 0);
  assert.equal(sunkHeight(30, endPlace(0, 1, 0, 1)), 30);
});

void test('an end facing the camera drops deeper than one facing away', (): void => {
  assert.equal(facingShare(1, 1), 1);
  assert.ok(facingShare(-1, -1) < 1e-9);
  assert.equal(facingShare(0, 0), 0.5);
});

void test('every sample along one side of the map faces the same way, so its rock keeps one smooth outline', (): void => {
  const grid: SampleGrid = { columns: 20, rows: 20, step: 0.5 };
  const faces = (column: number, row: number, ending: number, source: number): number => outwardFacing(grid, row * grid.columns + column, ending, source);
  for (let row: number = 1; row < 19; row += 1) {
    const left: number = row * grid.columns;
    for (const source of [205, 210, 295]) {
      assert.equal(faces(0, row, left, source), 0);
      assert.equal(faces(3, row, left, source), 0);
      assert.equal(faces(19, row, left + 19, source), 1);
      assert.equal(faces(16, row, left + 19, source), 1);
    }
  }
  assert.equal(faces(10, 15, 15 * grid.columns + 10, 10 * grid.columns + 10), 1);
});

void test('rock may stand higher the further it is from the border, with no limit past the reach', (): void => {
  assert.equal(borderRise(0), 0);
  assert.ok(borderRise(6) < borderRise(12));
  assert.equal(borderRise(GROUND_SINK.borderReach), Number.POSITIVE_INFINITY);
});

void test('the ends of an arena sink under its floor and fade out, and no floor sample moves', (): void => {
  const field: Field = groundField(zoneOf('still_heart'));
  const lowestFloor: number = field.heights.reduce((low: number, height: number, at: number): number => (field.floor[at] === 1 ? Math.min(low, height) : low), Number.POSITIVE_INFINITY);
  for (let row: number = 0; row < field.rows; row += 1) {
    for (let column: number = 0; column < field.columns; column += 1) {
      const at: number = row * field.columns + column;
      if (field.floor[at] === 1) {
        assert.equal(dropOf(field, at), 0);
        assert.equal(coverOf(field, at), 1);
      } else if (row === 0 || column === 0 || row === field.rows - 1 || column === field.columns - 1) {
        assert.equal(coverOf(field, at), 0);
        assert.ok((field.heights[at] ?? 0) <= lowestFloor - GROUND_SINK.farDepth + 1, `${column},${row}`);
      }
    }
  }
});

void test('the Hideout keeps its ground, since its barrier closes it', (): void => {
  const field: Field = groundField(zoneOf('hideout'));
  assert.equal(field.cover.length + field.drop.length, 0);
  assert.ok(field.heights.every((_: number, at: number): boolean => dropOf(field, at) === 0 && coverOf(field, at) === 1));
});

void test('nothing that stands off the floor is left hanging over sunk ground', (): void => {
  for (const id of ['ledger_hall', 'ledger_hall_3']) {
    const zone: ZoneDef = zoneOf(id);
    const field: Field = groundField(zone);
    const outside: ZoneProp[] = zone.props.filter((prop: ZoneProp): boolean => !isFloorCell(zone, Math.floor(prop.x / zone.cellSize), Math.floor(prop.z / zone.cellSize)));
    assert.ok(outside.length > 0, id);
    for (const prop of outside) {
      const at: number = Math.round(prop.z / GROUND_TERRAIN.step) * field.columns + Math.round(prop.x / GROUND_TERRAIN.step);
      assert.equal(dropOf(field, at), 0, `${id} ${prop.prop} at ${prop.x},${prop.z}`);
    }
  }
});

void test('in the Columned Hall tall rock comes down only between the camera and the path', (): void => {
  const zone: ZoneDef = zoneOf('ledger_hall_2');
  const field: Field = groundField(zone);
  const last: number = field.columns - 1;
  const third: number = Math.floor(field.rows / 3);
  const drops = (column: number): number[] => Array.from({ length: third }, (_: unknown, step: number): number => {
    return dropOf(field, (third + step) * field.columns + column);
  });
  const far: number = Math.max(...drops(0));
  const near: number = Math.min(...drops(last));
  assert.ok(far * 2 < near, `far ${far.toFixed(2)}, near ${near.toFixed(2)}`);
});

void test('a scattered rock goes down with the ground it lies on, and one on the floor stays', (): void => {
  const zone: ZoneDef = zoneOf('still_heart');
  const field: Field = groundField(zone);
  const middle: number = Math.floor(field.columns / 2);
  assert.ok(sunkBy(zone, middle * GROUND_TERRAIN.step, 0) > GROUND_SINK.farDepth - 1);
  assert.equal(sunkBy(zone, middle * GROUND_TERRAIN.step, Math.floor(field.rows / 2) * GROUND_TERRAIN.step), 0);
  assert.equal(sunkBy(zoneOf('hideout'), 1, 1), 0);
});

void test('a loose rock on the path stays on it where the rock wall beside it sinks', (): void => {
  for (const id of ['ledger_hall_3', 'still_heart']) {
    const zone: ZoneDef = zoneOf(id);
    const pieces: StaticPlacement[] = staticPlacements(content, zone, 1);
    let edge: number = 0;
    for (const piece of pieces) {
      const sunk: number = sunkBy(zone, piece.x, piece.z);
      if (!floorAt(zone, piece.x, piece.z)) continue;
      edge += 1;
      assert.ok(sunk < SETTLE.foot, `${id} ${piece.prop} at ${piece.x.toFixed(1)},${piece.z.toFixed(1)} went ${sunk.toFixed(2)} m under the path`);
    }
    assert.ok(edge > 0, id);
  }
});

void test('no loose rock hangs over ground that sinks, not even where only one corner under it does', (): void => {
  const zone: ZoneDef = zoneOf('still_reach');
  const field: Field = groundField(zone);
  let over: number = 0;
  for (const piece of staticPlacements(content, zone, 1)) {
    const first: number = Math.floor(piece.z / GROUND_TERRAIN.step) * field.columns + Math.floor(piece.x / GROUND_TERRAIN.step);
    if ([first, first + 1, first + field.columns, first + field.columns + 1].every((at: number): boolean => dropOf(field, at) === 0)) continue;
    over += 1;
    const hang: number = liftAt(zone, piece.x, piece.z) - sunkBy(zone, piece.x, piece.z) - fieldHeight(field, piece.x, piece.z);
    assert.ok(hang < SETTLE.hang, `${piece.prop} at ${piece.x.toFixed(1)},${piece.z.toFixed(1)} hangs ${hang.toFixed(2)} m over the ground`);
  }
  assert.ok(over > 0);
});

void test('only ground that fades is drawn see-through, and it ends in nothing', (): void => {
  const layers: Map<GroundLayer, Batch[]> = layersOf(zoneOf('still_heart'));
  const alphas = (layer: GroundLayer): number[] => (layers.get(layer) ?? []).flatMap((batch: Batch): number[] => batch.colors.filter((_: number, index: number): boolean => index % 4 === 3));
  assert.ok(alphas('solid').every((alpha: number): boolean => alpha === 1));
  const fading: number[] = alphas('bed');
  assert.ok(fading.length > 0);
  assert.ok(fading.includes(0));
  assert.ok(fading.some((alpha: number): boolean => alpha > 0 && alpha < 1));
});
