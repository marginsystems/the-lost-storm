import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { requestLandscape, landscapePalette, patchLandscape } from './landscape.ts';
import { patchPropShader, type ShaderSource } from './prop-surface.ts';
import { patchGroundShader } from './wet-ground.ts';

function physical(): ShaderSource {
  return { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
}

void test('each zone has a distinct surface treatment with a sky and key fallback for new zones', (): void => {
  const zones = loadContent().zones;
  const profiles: Set<string> = new Set();
  for (const zone of zones.values()) {
    const palette = landscapePalette(zone);
    assert.ok(palette.span > 0);
    profiles.add(JSON.stringify([palette.finish, palette.deposit, palette.shaft, palette.angle, palette.span]));
  }
  assert.equal(profiles.size, zones.size);
  const town = must(zones.get('hideout'), 'hideout');
  assert.equal(landscapePalette({ ...town, id: 'unseen' }).deposit, town.ambience.skyColor);
});

void test('ground and prop finishes share the active zone and ignore stale disposal', (): void => {
  const zones = loadContent().zones;
  const floor = physical();
  patchGroundShader(floor, 0.5);
  patchLandscape(floor, false);
  const prop = physical();
  patchPropShader(prop, { tileMetres: null, wet: 0, ground: 0 });
  assert.match(prop.fragmentShader, /vec3 landPoint = vPropWorld/);
  assert.match(floor.fragmentShader, /float landPool = groundNoise/);
  assert.doesNotMatch(floor.fragmentShader, /propAbove|vPropWorld/);
  const strength = must(floor.uniforms['uRelief'], 'strength');
  assert.equal(prop.uniforms['uRelief'], strength);
  const first = requestLandscape(must(zones.get('hideout'), 'town'), false)();
  const late = requestLandscape(must(zones.get('lava_depths'), 'lava'), false);
  const ready = requestLandscape(must(zones.get('still_heart'), 'ice'), true);
  requestLandscape(must(zones.get('ledger_court'), 'failed build'), false);
  const second = ready();
  const stale = late();
  stale();
  first();
  assert.ok(strength.value > 0 && strength.value < 1);
  second();
  assert.equal(strength.value, 0);
});
