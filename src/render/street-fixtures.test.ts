import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstancedBufferGeometry, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { createCampSmoke } from './camp-smoke.ts';
import { fixtureLights, ventsSteam } from './street-fixtures.ts';
import { zoneBakeScene } from './zone-bake-scene.ts';

void test('a turned clock lights the opening between its two solid piers and shares the lamp positions with Cycles', (): void => {
  const content = loadContent();
  const clock = must(content.props.get('market_clock'), 'clock');
  assert.equal(clock.footprints.length, 2);
  for (const pier of clock.footprints) assert.ok(pier.every((point): boolean => Math.abs(point.x) > 2));
  const scene = zoneBakeScene(content, must(content.zones.get('hideout'), 'hideout'));
  const placed = must(scene.placements.find((p): boolean => p.prop === clock.id), 'arch');
  const lights = fixtureLights(placed);
  assert.equal(lights.length, 2);
  for (const light of lights) {
    const offset = new Vector3(light.x - placed.x, light.y - placed.y, light.z - placed.z);
    offset.applyAxisAngle(new Vector3(0, 1, 0), -placed.yaw);
    assert.ok(Math.abs(offset.z) < 0.01);
    assert.ok(Math.abs(Math.abs(offset.x) - 1.52) < 0.01);
    assert.ok(scene.lights.some((source): boolean => Math.hypot(source.x - light.x, source.z - light.z, source.y - light.y) < 0.01));
  }
});

void test('a grate stays passable and vents cool vapour through the shared smoke mesh without starting a fire', (): void => {
  const grate = must(loadContent().props.get('steam_grate'), 'grate');
  assert.equal(ventsSteam(grate.model), true);
  assert.equal(grate.light, null);
  assert.equal(grate.footprints.length, 0);
  const smoke = must(createCampSmoke([], [new Vector3(3, 0, 7)]), 'vapour');
  const mesh: unknown = smoke.mesh.geometry;
  assert.ok(mesh instanceof InstancedBufferGeometry);
  assert.equal(mesh.getAttribute('aWisp').getW(0), 1);
  smoke.dispose();
});
