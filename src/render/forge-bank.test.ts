import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { FORGE_ROCKS } from './forge-bank.ts';
import { FORGE_SURFACES, forgeSite } from './wind-site.ts';
import { zoneModels, zoneSurfaces } from './zone-assets.ts';

void test('the forge bank uses cached rocks and existing forge surfaces without moving the site', (): void => {
  const content = loadContent();
  const zone = content.zones.get('lava_depths_2');
  assert.ok(zone);
  const site = forgeSite(content, zone);
  assert.ok(site);
  const models = zoneModels(content, zone);
  const surfaces = zoneSurfaces(content, zone);
  const shared = new Set<string>(Object.values(FORGE_SURFACES));
  for (const id of FORGE_ROCKS) {
    const prop = content.props.get(id);
    assert.ok(prop);
    assert.ok(models.has(prop.model));
    for (const surface of Object.values(prop.surfaces)) {
      assert.ok(shared.has(surface));
      assert.ok(surfaces.has(surface));
    }
  }
  assert.deepEqual(forgeSite(content, zone), site);
});
