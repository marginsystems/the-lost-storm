import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catchFires, FIRES_CATCH, stepFires } from './fires-catch.ts';
import { ZONE_LIGHT, ZONE_LIGHT_UNIFORMS } from './zone-light-bake.ts';

const DT: number = 1 / 60;
const SHOWN: { readonly seconds: number; readonly flare: number; readonly jump: number } = { seconds: 2.5, flare: 1.15, jump: 0.09 };

function pools(): number {
  return ZONE_LIGHT_UNIFORMS.uZoneLightGains.value.z;
}

void test('fires that nobody lit anew burn at their full light', (): void => {
  assert.equal(stepFires(DT), 1);
  assert.equal(pools(), ZONE_LIGHT.poolGain);
});

void test('on arrival the fires start as embers, flare up without a jump and settle at exactly their own light', (): void => {
  catchFires();
  assert.ok(Math.abs(pools() - ZONE_LIGHT.poolGain * FIRES_CATCH.embers) < 1e-9);
  let before: number = FIRES_CATCH.embers;
  let most: number = 0;
  for (let time: number = 0; time < SHOWN.seconds; time += DT) {
    const share: number = stepFires(DT);
    assert.ok(Math.abs(share - before) < SHOWN.jump, `${before} to ${share}`);
    assert.ok(Math.abs(pools() - ZONE_LIGHT.poolGain * share) < 1e-9);
    before = share;
    most = Math.max(most, share);
  }
  assert.ok(most > 1 && most < SHOWN.flare, String(most));
  assert.equal(before, 1);
  assert.equal(pools(), ZONE_LIGHT.poolGain);
});

void test('a long frame during the arrival never throws the light past its flare', (): void => {
  catchFires();
  for (let frame: number = 0; frame < 200; frame += 1) assert.ok(stepFires(0.4) < SHOWN.flare);
  assert.equal(stepFires(0.4), 1);
});
