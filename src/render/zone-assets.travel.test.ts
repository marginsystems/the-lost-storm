import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { cachedZones, zoneModels, zoneResources, zoneSurfaces } from './zone-assets.ts';

void test('desktop travel retains the Harbour and its return route without keeping the distant Archive', (): void => {
  const content: Content = loadContent();
  const harbour: ZoneDef | undefined = content.zones.get('wicks_harbour');
  const street: ZoneDef | undefined = content.zones.get('bleeding_street');
  const archive: ZoneDef | undefined = content.zones.get('reeves_archive');
  assert.ok(harbour && street && archive);
  const { models, surfaces } = zoneResources(content, cachedZones(content, harbour, false, null));
  for (const zone of [harbour, street]) {
    for (const model of zoneModels(content, zone)) assert.ok(models.has(model), model);
    for (const surface of zoneSurfaces(content, zone)) assert.ok(surfaces.has(surface), surface);
  }
  assert.ok([...zoneModels(content, archive)].some((model: string): boolean => !models.has(model)));
  assert.ok([...zoneSurfaces(content, archive)].some((surface: string): boolean => !surfaces.has(surface)));
});
