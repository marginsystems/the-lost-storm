import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firePlace, lightLook, VOID_LIGHT } from './void-light.ts';

void test('the way out keeps its full fog glow in the mist and reads as a light on rock once it stands on the shore', (): void => {
  assert.deepEqual(lightLook(null), { pool: 1, pillar: 1, fire: 1, land: 0 });
  assert.deepEqual(lightLook(-10), { pool: 1, pillar: 1, fire: 1, land: 0 });
  const ashore = lightLook(20);
  assert.ok(Math.abs(ashore.pool - VOID_LIGHT.land.pool) < 1e-9);
  assert.ok(Math.abs(ashore.pillar - VOID_LIGHT.land.pillar) < 1e-9);
  assert.ok(Math.abs(ashore.fire - VOID_LIGHT.land.fire) < 1e-9);
  const between = lightLook(1);
  assert.ok(between.pool < 1 && between.pool > VOID_LIGHT.land.pool);
});

void test('on the shore the light burns between the hero and the stair, higher up, so the steps catch it', (): void => {
  assert.deepEqual(firePlace(null, 0), { x: 0, y: VOID_LIGHT.fireHeight, z: 0 });
  const ashore = firePlace({ x: 0, z: 1 }, 1);
  assert.equal(ashore.z, VOID_LIGHT.land.inland);
  assert.ok(ashore.y > VOID_LIGHT.fireHeight);
});
