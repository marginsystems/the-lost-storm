import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Scene, type PointLight } from 'three';
import { must } from '../../test/support.ts';
import { returnLightSlots, takeLightSlots } from './zone-light-slots.ts';

void test('forty map changes reuse the same ten light IDs and detach retired groups', (): void => {
  const scene: Scene = new Scene();
  const ids: Set<number> = new Set<number>();
  for (let visit: number = 0; visit < 40; visit += 1) {
    const zone: Group = new Group();
    const places: Group = new Group();
    const lights: PointLight[] = takeLightSlots(scene, zone, 6);
    const markers: PointLight[] = takeLightSlots(scene, places, 4, 1.8);
    assert.equal(zone.children.length, 6);
    assert.equal(places.children.length, 4);
    for (const light of [...lights, ...markers]) ids.add(light.id);
    returnLightSlots(scene, markers);
    returnLightSlots(scene, lights);
    assert.equal(zone.children.length + places.children.length, 0);
    assert.equal(lights.length + markers.length, 0);
  }
  assert.equal(ids.size, 10);
});

void test('reused lights start neutral and stay exclusive across scene and budget changes', (): void => {
  const scene: Scene = new Scene();
  const first: PointLight[] = takeLightSlots(scene, new Group(), 1);
  const light: PointLight = must(first[0], 'first slot');
  light.visible = false;
  light.intensity = 3;
  light.color.setHex(0xff0000);
  light.position.set(1, 2, 3);
  light.distance = 8;
  returnLightSlots(scene, first);
  returnLightSlots(scene, first);
  assert.deepEqual(takeLightSlots(scene, new Group(), 0), []);
  assert.notEqual(takeLightSlots(new Scene(), new Group(), 1)[0], light);
  const next: PointLight[] = takeLightSlots(scene, new Group(), 2, 1.8);
  assert.equal(next[0], light);
  assert.notEqual(next[1], light);
  assert.equal(light.visible, true);
  assert.equal(light.intensity, 0);
  assert.equal(light.color.getHex(), 0xffffff);
  assert.deepEqual(light.position.toArray(), [0, 0, 0]);
  assert.equal(light.distance, 1);
  assert.equal(light.decay, 1.8);
});
