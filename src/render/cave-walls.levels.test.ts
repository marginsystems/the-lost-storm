import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import { caveAirLook } from './cave-air.ts';
import { caveWallLook } from './cave-wall-look.ts';
import type { OutlinePoint } from './cave-wall-outline.ts';
import { caveOutlines } from './cave-wall-outline.ts';
import type { WallBatch } from './cave-walls.ts';
import { CAVE_WALLS, caveWallBatches, footReach, hideLimit, wallTint } from './cave-walls.ts';
import { drawnGround } from './ground-terrain.ts';

interface Level {
  readonly zone: ZoneDef;
  readonly look: CaveWallLook;
  readonly points: readonly OutlinePoint[];
  readonly batches: readonly WallBatch[];
}

const CAVE: string = 'under_hall';
const CREST: number = CAVE_WALLS.footing.length + CAVE_WALLS.rows.length;
const ROWS: number = CREST + CAVE_WALLS.caps.length + 1;
const zones: readonly ZoneDef[] = [...loadContent().zones.values()].filter((zone: ZoneDef): boolean => zone.id.startsWith(CAVE));
const deeper: readonly Level[] = zones.filter((zone: ZoneDef): boolean => zone.id !== CAVE).map((zone: ZoneDef): Level => {
  const look: CaveWallLook = must(caveWallLook(zone), zone.id);
  return { zone, look, points: drained(caveOutlines(zone)).flat(), batches: drained(caveWallBatches(zone, look)) };
});

function onFloor(zone: ZoneDef, x: number, z: number): boolean {
  return isFloorCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize));
}

function nearest(points: readonly OutlinePoint[], at: Vec2): OutlinePoint {
  return points.reduce((best: OutlinePoint, point: OutlinePoint): OutlinePoint => (Math.hypot(point.x - at.x, point.z - at.z) < Math.hypot(best.x - at.x, best.z - at.z) ? point : best));
}

void test('every level of the first caves stands between rock walls and has air of its own', (): void => {
  assert.deepEqual(zones.map((zone: ZoneDef): string => zone.id).toSorted(), ['under_hall', 'under_hall_2', 'under_hall_3']);
  for (const zone of zones) {
    assert.notEqual(caveWallLook(zone), null, zone.id);
    assert.notEqual(caveAirLook(zone), null, zone.id);
  }
});

void test('the levels tint the same rock, so a way down compiles no new wall shader', (): void => {
  const looks: readonly CaveWallLook[] = zones.map((zone: ZoneDef): CaveWallLook => must(caveWallLook(zone), zone.id));
  assert.equal(new Set<string>(looks.map((look: CaveWallLook): string => look.shade)).size, looks.length);
  assert.equal(new Set<string>(looks.map((look: CaveWallLook): string => look.surface)).size, 1);
  assert.equal(new Set<number>(looks.map((look: CaveWallLook): number => wallTint(look).g)).size, 1);
});

void test('the walls of the deeper levels turn their backs to the rock and never stand over a path behind them', (): void => {
  for (const { zone, look, points, batches } of deeper) {
    const astray: number = points.filter((point: OutlinePoint): boolean => onFloor(zone, point.x + point.outX * 0.9, point.z + point.outZ * 0.9)).length;
    assert.ok(astray / points.length < 0.02, `${zone.id}: ${astray} of ${points.length} points look back onto the floor`);
    for (const batch of batches) {
      for (let vertex: number = 0; vertex < batch.rises.length; vertex += 1) {
        const row: number = vertex % ROWS;
        if (row < CREST || row === ROWS - 1) continue;
        const x: number = batch.positions[vertex * 3] ?? 0;
        const z: number = batch.positions[vertex * 3 + 2] ?? 0;
        assert.ok((batch.rises[vertex] ?? 0) <= hideLimit(zone, look, x, z) + 0.01, `${zone.id}: ${x}, ${z}`);
      }
    }
  }
});

void test('the rock of the deeper levels stands on their floor and leaves no dark gap at a corner', (): void => {
  for (const { zone, points, batches } of deeper) {
    let feet: number = 0;
    for (const batch of batches) {
      for (let start: number = 0; start < batch.rises.length; start += ROWS) {
        const x: number = batch.positions[start * 3] ?? 0;
        const z: number = batch.positions[start * 3 + 2] ?? 0;
        if (!onFloor(zone, x, z)) continue;
        feet += 1;
        assert.ok((batch.positions[start * 3 + 1] ?? 0) > drawnGround(zone, x, z), `${zone.id}: the foot sinks at ${x}, ${z}`);
      }
    }
    assert.ok(feet > 1000, zone.id);
    for (let row: number = 0; row < zoneRows(zone); row += 3) {
      for (let column: number = 0; column < zoneColumns(zone); column += 3) {
        const corner: Vec2 = { x: column * zone.cellSize, z: row * zone.cellSize };
        const floors: number = [[0.1, 0.1], [-0.1, 0.1], [0.1, -0.1], [-0.1, -0.1]].filter(([dx = 0, dz = 0]: readonly number[]): boolean => onFloor(zone, corner.x + dx, corner.z + dz)).length;
        if (floors === 0 || floors === 4) continue;
        const point: OutlinePoint = nearest(points, corner);
        const uncovered: number = (point.x - corner.x) * point.outX + (point.z - corner.z) * point.outZ - footReach(zone, point);
        assert.ok(uncovered < 0.3, `${zone.id}: ${corner.x}, ${corner.z} lies ${uncovered} in front of the rock`);
      }
    }
  }
});

void test('every way in and out of the deeper levels stays clear of the rock', (): void => {
  for (const { zone, points } of deeper) {
    for (const place of [...zone.exits, ...zone.checkpoints, zone.playerStart, must(zone.waypoint, 'waypoint')]) {
      assert.ok(onFloor(zone, place.x, place.z), `${zone.id}: ${place.x}, ${place.z}`);
      const wall: OutlinePoint = nearest(points, place);
      assert.ok(Math.hypot(wall.x - place.x, wall.z - place.z) > 1.5, `${zone.id}: rock stands on ${place.x}, ${place.z}`);
    }
  }
});
