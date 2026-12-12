import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { isFloorCell } from '../../sim/nav/layout.ts';
import { heightAt } from '../../sim/nav/terrain.ts';
import { horizons, horizonHeight } from './horizons.ts';
import { zoneModels, zoneSurfaces } from './zone-assets.ts';

const content: Content = loadContent();

void test('each skyline belongs to its zone cache and stays beyond playable ground', (): void => {
  const regions = new Set<string>();
  for (const zone of content.zones.values()) {
    const models: Set<string> = zoneModels(content, zone);
    const surfaces: Set<string> = zoneSurfaces(content, zone);
    for (const horizon of horizons(zone)) {
      regions.add(zone.id);
      assert.ok(models.has(horizon.model));
      for (const id of Object.values(horizon.surfaces)) {
        assert.ok(surfaces.has(id));
        assert.ok(content.surfaces.has(id));
      }
      const platform: number = heightAt(zone, zone.playerStart.x, zone.playerStart.z);
      assert.equal(horizonHeight(zone, horizon) - horizon.y, platform);
      if (horizon.foreground) continue;
      assert.equal(isFloorCell(zone, Math.floor(horizon.x / zone.cellSize), Math.floor(horizon.z / zone.cellSize)), false, horizon.model);
    }
  }
  assert.deepEqual(regions, new Set(['the_landing', 'still_reach', 'lava_depths']));
});

void test('the ceremonial gate stands on the paired cairns and leaves the waypoint open', (): void => {
  const zone = content.zones.get('the_landing');
  assert.ok(zone !== undefined && zone.waypoint !== null);
  const gates = horizons(zone).filter((horizon): boolean => horizon.foreground);
  assert.equal(gates.length, 1);
  const gate = gates[0];
  assert.ok(gate !== undefined);
  for (const offset of [-4.1, 4.1]) {
    const x: number = gate.x + offset * gate.scale;
    assert.ok(zone.props.some((p): boolean => p.prop === 'dry_cairn' && Math.abs(p.x - x) < 0.01 && Math.abs(p.z - gate.z) < 0.01));
    assert.ok(Math.hypot(zone.waypoint.x - x, zone.waypoint.z - gate.z) > zone.waypoint.radius);
  }
});
