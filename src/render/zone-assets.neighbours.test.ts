import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { navGridPrepared } from '../../sim/nav/grid.ts';
import { must } from '../../test/support.ts';
import { cachedZones, zoneResources } from './zone-assets.ts';
import { forgeListed, forgeSite, windListed, windSite } from './wind-site.ts';

function prepared(content: Content, zone: ZoneDef): boolean {
  return navGridPrepared(zone, content.props, content.surfaces, content.player.radius);
}

void test('listing what a Descent level and its neighbours need builds none of their walking maps', (): void => {
  const content: Content = loadContent();
  for (const id of ['lava_depths', 'lava_depths_2', 'lava_depths_3', 'storm_rim', 'storm_rim_2']) {
    const zones: Set<ZoneDef> = cachedZones(content, must(content.zones.get(id), id), false, null);
    zoneResources(content, zones);
    for (const zone of zones) assert.equal(prepared(content, zone), false, `${id} built ${zone.id}`);
  }
});

void test('every zone listed for a forge or a wind tower has room for it, so no model is loaded for nothing', (): void => {
  const content: Content = loadContent();
  const listed: ZoneDef[] = [...content.zones.values()].filter((zone: ZoneDef): boolean => forgeListed(zone) || windListed(zone));
  assert.ok(listed.length > 0);
  for (const zone of listed) assert.notEqual(forgeSite(content, zone) ?? windSite(content, zone), undefined, zone.id);
});
