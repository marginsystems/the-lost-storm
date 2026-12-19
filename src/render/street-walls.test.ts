import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, wallEdges } from '../../sim/nav/layout.ts';
import { streetWalls, type ShorePiece } from './street-walls.ts';
import { shoreKit } from './shore-kits.ts';
import { buildRim } from './ground-rim.ts';
import type { Batch } from './ground.ts';
import { zoneModels, zoneSurfaces } from './zone-assets.ts';

const content: Content = loadContent();
const ids: ReadonlySet<string> = new Set(['crossing_works', 'sluice_yard', 'holding_vault', 'lampbreak_road', 'expedition_low_water_works', 'expedition_siftworks', 'expedition_borrowed_parish', 'the_threshold', 'the_landing', 'open_crossing', 'bleeding_street', 'wicks_harbour', 'torn_hearth', 'threads_seam', 'first_margin', 'reeves_archive', 'dam_of_hours', 'the_first_book', 'expedition_shutter_row']);

function check(zone: ZoneDef): void {
  const kit = shoreKit(zone);
  assert.ok(kit);
  const pieces: ShorePiece[] = streetWalls(zone);
  assert.deepEqual(pieces, streetWalls(zone));
  const courses: ShorePiece[] = pieces.filter((piece: ShorePiece): boolean => piece.model !== kit.pier);
  const edges = wallEdges(zone);
  assert.equal(courses.length, edges.length);
  for (const [i, edge] of edges.entries()) {
    const piece: ShorePiece | undefined = courses[i];
    assert.ok(piece);
    assert.ok(Math.abs(Math.hypot(piece.x - edge.x, piece.z - edge.z) - 0.44 * zone.cellSize / 3) < 0.001);
    assert.equal(piece.rise > 0.8, edge.tall);
    assert.ok(Math.abs(piece.x + Math.sin(piece.yaw) * 0.44 * piece.scale - edge.x) < 0.001);
    assert.ok(Math.abs(piece.z + Math.cos(piece.yaw) * 0.44 * piece.scale - edge.z) < 0.001);
  }
  for (const piece of pieces) assert.equal(isFloorCell(zone, Math.floor(piece.x / zone.cellSize), Math.floor(piece.z / zone.cellSize)), false);
  const models: Set<string> = zoneModels(content, zone);
  const surfaces: Set<string> = zoneSurfaces(content, zone);
  for (const model of [kit.pier, ...kit.courses]) {
    assert.ok(models.has(model));
  }
  for (const surface of Object.values(kit.surfaces)) assert.ok(content.surfaces.has(surface) && surfaces.has(surface), surface);
  const batch: Batch = { positions: [], normals: [], colors: [], indices: [], uvs: [] };
  buildRim(zone, batch);
  assert.ok(batch.positions.length > edges.length);
  assert.equal(streetWalls(zone, true).length, 0);
}

void test('Each act has a distinct kit on the blocked side of every final edge', (): void => {
  const seen: Set<string> = new Set();
  for (const zone of content.zones.values()) {
    if (!ids.has(zone.id)) {
      assert.equal(streetWalls(zone).length, 0);
      continue;
    }
    check(zone);
    const kit = shoreKit(zone);
    assert.ok(kit);
    assert.ok(!seen.has(kit.pier));
    seen.add(kit.pier);
  }
  assert.equal(seen.size, [...ids].filter((id: string): boolean => !id.startsWith('expedition_') || content.zones.has(id)).length);
});

void test('the narrow channel at the southern First Margin shelf has a barrier on each bank', (): void => {
  const margin: ZoneDef | undefined = content.zones.get('first_margin');
  assert.ok(margin);
  const channel: ZoneDef = { ...margin, tiles: ['hhhhhh', 'hh    ', 'hhhhhh'] };
  check(channel);
  const pieces: ShorePiece[] = streetWalls(channel);
  for (const x of [7.5, 10.5, 13.5, 16.5]) {
    const banks: ShorePiece[] = pieces.filter((p: ShorePiece): boolean => p.x === x && p.z > 3 && p.z < 6);
    assert.equal(banks.length, 2);
  }
  check({ ...margin, tiles: ['hhh', 'h h', 'hhh'] });
});

void test('both sides of a Crossing Works shortcut stay marked at production and expedition scale', (): void => {
  const works: ZoneDef | undefined = content.zones.get('crossing_works');
  assert.ok(works);
  const tile: string | undefined = Object.keys(works.floors)[0];
  assert.ok(tile !== undefined);
  for (const cellSize of [2, 3]) {
    const zone: ZoneDef = { ...works, cellSize, tiles: [tile.repeat(3), tile + ' ' + tile, tile.repeat(3)] };
    check(zone);
    const banks: ShorePiece[] = streetWalls(zone).filter((piece: ShorePiece): boolean => piece.z === cellSize * 1.5 && piece.x > cellSize && piece.x < cellSize * 2);
    assert.equal(banks.length, 2);
  }
});
