import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PointLight } from 'three';
import { Group, Scene } from 'three';
import { PRESETS } from '../settings/settings.ts';
import { lightCensus } from './light-census.ts';
import { showLightSlots, takeLightSlots, ZONE_LAMPS, zoneLamps } from './zone-light-slots.ts';

function lamps(slots: readonly PointLight[]): number {
  return slots.filter((light: PointLight): boolean => light.visible).length;
}

void test('an area shows the lamps of the chosen preset at once, so its shaders are built for the count the first frame has', (): void => {
  const scene: Scene = new Scene();
  const area: Group = new Group();
  scene.add(area);
  const slots: PointLight[] = takeLightSlots(scene, area, ZONE_LAMPS.most);
  assert.equal(showLightSlots(slots, PRESETS.medium.lights), PRESETS.medium.lights);
  assert.equal(lamps(slots), PRESETS.medium.lights);
  assert.equal(lightCensus(scene), `PointLight:${PRESETS.medium.lights}`);
  assert.equal(showLightSlots(slots, PRESETS.low.lights), PRESETS.low.lights);
  assert.equal(lamps(slots), PRESETS.low.lights);
});

void test('a preset can ask for more lamps than there are, or for less than none', (): void => {
  const slots: PointLight[] = takeLightSlots(new Scene(), new Group(), 3);
  assert.equal(showLightSlots(slots, 9), 3);
  assert.equal(lamps(slots), 3);
  assert.equal(showLightSlots(slots, -1), 0);
  assert.equal(lamps(slots), 0);
});

void test('the lamps an area will have are known before it is built', (): void => {
  const most: number = ZONE_LAMPS.most;
  assert.ok(zoneLamps() <= most);
  assert.equal(zoneLamps(1), 1);
  assert.equal(zoneLamps(-2), 0);
  assert.equal(zoneLamps(most * 4), zoneLamps());
});
