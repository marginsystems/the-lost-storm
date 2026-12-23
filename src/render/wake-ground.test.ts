import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture } from 'three';
import type { Vector2 } from 'three';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { WakeFloor, WakeGround } from './wake-ground.ts';
import { createWakeGround, wakeFloor, wakeSun, wakeWay } from './wake-ground.ts';

void test('the first ground a player stands on is laid with the stones and the sand of the shore they walk to', (): void => {
  const content: Content = loadContent();
  const zone: ZoneDef | undefined = content.zones.get('between');
  assert.ok(zone !== undefined);
  const floor: WakeFloor | null = wakeFloor(content, zone);
  assert.equal(floor?.stone.id, zone.void?.shore?.path?.surface);
  assert.equal(floor?.earth.id, zone.void?.shore?.ground?.sand);
  assert.notEqual(floor?.stone.normal, null);
});

void test('a place without a shore keeps its plain ground and loads nothing for it', async (): Promise<void> => {
  const content: Content = loadContent();
  const hideout: ZoneDef | undefined = content.zones.get('hideout');
  assert.ok(hideout !== undefined);
  assert.equal(wakeFloor(content, hideout), null);
  const blank: DataTexture = new DataTexture(new Uint8Array(4), 1, 1);
  const ground: WakeGround = createWakeGround(null, blank, { value: 0 });
  assert.equal(ground.uniforms.uWakeMetres.value.x, 0);
  assert.equal(ground.uniforms.uWakeStone.value, blank);
  await ground.ready;
});

void test('the road runs out of the arch toward the player, and the stones catch the storm light from its own side', (): void => {
  const way: Vector2 = wakeWay();
  const sun: Vector2 = wakeSun(way);
  assert.ok(Math.abs(way.length() - 1) < 1e-9 && Math.abs(sun.length() - 1) < 1e-9);
  assert.ok(way.x > 0 && way.y > 0);
  assert.ok(sun.x < 0 && sun.y > 0);
});
