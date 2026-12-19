import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { floorCells, isFloorCell, tileAtCell } from '../../sim/nav/layout.ts';
import { keepZones } from '../../sim/zone-cache.ts';
import type { ShapedBatch } from './ground.ts';
import { floorGrid, GROUND, groundBatches, wornPoint } from './ground.ts';
import { weatheredBank } from './shore-kits.ts';

const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

function key(x: number, z: number): string {
  return `${Math.fround(x)},${Math.fround(z)}`;
}

function covered(batch: ShapedBatch | undefined): Set<string> {
  const points: Set<string> = new Set<string>();
  if (batch === undefined) return points;
  for (let i: number = 0; i < batch.positions.length / 3; i += 1) {
    if ((batch.colors[4 * i + 3] ?? 0) < 0.999) continue;
    const x: number = (batch.positions[3 * i] ?? 0);
    const z: number = (batch.positions[3 * i + 2] ?? 0);
    points.add(key(x, z));
  }
  return points;
}

function audit(content: Content, zone: ZoneDef): number {
  const batches = groundBatches(content, zone);
  const joins: Map<string, Set<string>> = new Map();
  for (const [id, batch] of batches.fringe) joins.set(id, covered(batch));
  const rim: Set<string> = covered(batches.overlay.get(zone.outside?.surface ?? ''));
  const grid = floorGrid(zone);
  let count: number = 0;
  for (const { column, row, tile } of floorCells(zone)) {
    const own: string | undefined = zone.floors[tile];
    assert.ok(own !== undefined);
    for (const [dc, dr] of SIDES) {
      const path: boolean = isFloorCell(zone, column + dc, row + dr);
      const other: string | undefined = zone.floors[tileAtCell(zone, column + dc, row + dr)];
      if (path && (other === own || dc + dr < 0)) continue;
      if (!path && zone.outside === null) continue;
      const reach: number = zone.cellSize / 2 + (path ? 0 : GROUND.openEdgeOverlap);
      for (const offset of [-0.25, 0, 0.25]) {
        const x: number = (column + 0.5 + dr * offset) * zone.cellSize + dc * reach;
        const z: number = (row + 0.5 + dc * offset) * zone.cellSize + dr * reach;
        const point: string = weatheredBank(zone) ? key(...wornPoint(zone, grid, x, z)) : key(x, z);
        const hidden: boolean = path ? joins.get(own)?.has(point) === true || joins.get(other ?? '')?.has(point) === true : rim.has(point);
        assert.ok(hidden, `${zone.id} exposed edge at ${column},${row} toward ${dc},${dr} between ${own} and ${other ?? 'outside'} at ${offset}`);
      }
      count += 1;
    }
  }
  return count;
}

void test('open streets cover material joins and outside edges in the generated mesh', (): void => {
  const content: Content = loadContent();
  const checked: Set<string> = new Set();
  for (const zone of content.zones.values()) {
    if (zone.walls !== null || zone.terrain !== null || zone.drifts.length > 0) continue;
    if (audit(content, zone) > 0) checked.add(zone.id);
    keepZones(null, new Set<ZoneDef>());
  }
  assert.ok(checked.has('threads_seam') && checked.has('wicks_harbour'));
});

void test('a newly named road has broken, graded cobble edges and an opaque inside corner', (): void => {
  const content: Content = loadContent();
  const zone: ZoneDef | undefined = content.zones.get('wicks_harbour');
  assert.ok(zone !== undefined);
  const road: ZoneDef = { ...zone, id: 'new_road', floors: { p: 'wet_planks', c: 'cobble' }, tiles: ['ppppp', 'ppcpp', 'pccpp', 'ppp  ', 'ppp  '] };
  assert.ok(audit(content, road) > 0);
  const batches = groundBatches(content, road);
  const strip = batches.fringe.get('cobble');
  assert.ok(strip !== undefined);
  const weights: Set<number> = new Set();
  for (let i: number = 0; i < strip.positions.length / 3; i += 1) {
    const alpha: number = strip.colors[i * 4 + 3] ?? 0;
    if (alpha > 0 && alpha < 1) weights.add(alpha);
  }
  assert.ok(weights.size > 8);
  const rock = batches.overlay.get(road.outside?.surface ?? '');
  assert.ok(covered(rock).has(key(3 * road.cellSize, 3 * road.cellSize)));
});
