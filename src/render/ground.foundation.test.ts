import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { GROUND, groundBatches } from './ground.ts';
import { shoreKit, weatheredBank } from './shore-kits.ts';

void test('walled streets keep opaque textured rock under the fading shelf across the whole camera view', (): void => {
  const content: Content = loadContent();
  const checked: Set<string> = new Set<string>();
  for (const zone of content.zones.values()) {
    if (weatheredBank(zone) || shoreKit(zone) === undefined || zone.outside === null) continue;
    const base = groundBatches(content, zone).solid.get(zone.outside.surface);
    assert.ok(base !== undefined, zone.id);
    const floor: number = zone.floorHeight + GROUND.foundationLift;
    assert.ok(floor < zone.floorHeight + GROUND.outsideLift);
    const left: number = -GROUND.foundationMargin;
    const right: number = zoneColumns(zone) * zone.cellSize + GROUND.foundationMargin;
    const back: number = zoneRows(zone) * zone.cellSize + GROUND.foundationMargin;
    assert.deepEqual(Array.from(base.positions.subarray(0, 12)), [left, floor, left, left, floor, back, right, floor, back, right, floor, left].map(Math.fround));
    assert.deepEqual(Array.from(base.uvs.subarray(0, 8)), [left, left, left, back, right, back, right, left]);
    assert.deepEqual(Array.from(base.indices.subarray(0, 6)), [0, 1, 2, 0, 2, 3]);
    for (const alpha of [3, 7, 11, 15]) assert.equal(base.colors[alpha], 1);
    checked.add(zone.id);
  }
  assert.ok(checked.has('threads_seam') && checked.has('wicks_harbour'));
});
