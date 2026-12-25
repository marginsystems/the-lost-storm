import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LightStand } from './void-light.ts';
import { firePlace, lightLook, stepLightStand, VOID_LIGHT } from './void-light.ts';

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

const STEP: number = 1 / 60;

function burning(): LightStand {
  const stand: LightStand = { at: null, strength: 0 };
  for (let step: number = 0; step < 600; step += 1) stepLightStand(stand, { x: 0, z: 0 }, STEP);
  return stand;
}

void test('a light that comes to the hero goes out where it stood before it burns at the new place, and never in one frame', (): void => {
  const stand: LightStand = burning();
  assert.ok(stand.strength > 0.99);
  let seconds: number = 0;
  for (let before: number = stand.strength; stand.at?.x === 0; seconds += STEP) {
    stepLightStand(stand, { x: 20, z: 5 }, STEP);
    assert.ok(Math.abs(stand.strength - before) < 0.1);
    before = stand.strength;
  }
  assert.deepEqual(stand.at, { x: 20, z: 5 });
  assert.ok(stand.strength < VOID_LIGHT.gone * 2 && seconds < 1.5);
  for (let step: number = 0; step < 300; step += 1) stepLightStand(stand, { x: 20, z: 5 }, STEP);
  assert.ok(stand.strength > 0.9);
});

void test('a light that walks along with the hero keeps burning', (): void => {
  const stand: LightStand = burning();
  for (let step: number = 1; step <= 120; step += 1) stepLightStand(stand, { x: step * 0.1, z: 0 }, STEP);
  assert.deepEqual(stand.at, { x: 12, z: 0 });
  assert.ok(stand.strength > 0.99);
});
