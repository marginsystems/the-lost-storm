import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { navGridPrepared } from '../../sim/nav/grid.ts';
import { possibleZoneModels, zoneModels } from './zone-assets.ts';

void test('listing what a zone may have loaded builds no walking map', (): void => {
  const content: Content = loadContent();
  for (const zone of content.zones.values()) {
    possibleZoneModels(content, zone);
    assert.equal(navGridPrepared(zone, content.props, content.surfaces, content.player.radius), false, zone.id);
  }
});

void test('every model a zone loads is among the ones it may have loaded, so all of them are let go', (): void => {
  const content: Content = loadContent();
  for (const zone of content.zones.values()) {
    const possible: ReadonlySet<string> = possibleZoneModels(content, zone);
    assert.deepEqual([...zoneModels(content, zone)].filter((model: string): boolean => !possible.has(model)), [], zone.id);
  }
});

void test('a zone with a forge or a wind tower may have loaded exactly what it loads', (): void => {
  const content: Content = loadContent();
  for (const id of ['lava_depths_2', 'storm_rim']) {
    const zone: ZoneDef | undefined = content.zones.get(id);
    assert.ok(zone !== undefined);
    assert.deepEqual(possibleZoneModels(content, zone), zoneModels(content, zone));
  }
});
