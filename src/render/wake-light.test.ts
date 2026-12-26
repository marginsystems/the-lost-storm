import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WakeStage } from '../../sim/world/wake.ts';
import { WAKE_SHOT } from '../opening/wake-shot.ts';
import type { LampGlow } from './mist-lamps.ts';
import type { LampOffset, WakeLights } from './wake-light.ts';
import { createWakeLights, lampOffset, reachShare, wakeCameraYaw, WAKE_LIGHT, wakeLit } from './wake-light.ts';
import { CAMERA } from './iso-camera.ts';
import type { ZoneWake } from '../../sim/content/story-types.ts';
import { wakeLength } from '../../sim/world/wake.ts';

function stage(settle: number): WakeStage {
  return { phase: settle > 0 ? 'settle' : 'rise', stir: 1, rise: settle > 0 ? 1 : 0.5, front: 0.5, settle, through: 0.5 };
}

function cameraSide(offset: LampOffset): { readonly toward: number; readonly right: number } {
  const yaw: number = (WAKE_SHOT.start.yawDegrees * Math.PI) / 180;
  return { toward: offset.x * Math.sin(yaw) + offset.z * Math.cos(yaw), right: offset.x * Math.cos(yaw) - offset.z * Math.sin(yaw) };
}

void test('the wake lights hold full through the rise and ease out over the settle, so play is never lit by them', (): void => {
  assert.equal(wakeLit(null), 0);
  assert.equal(wakeLit(stage(0)), 1);
  assert.equal(wakeLit(stage(1)), 0);
  let before: number = 1;
  for (let settle: number = 0; settle <= 1; settle += 0.01) {
    const lit: number = wakeLit(stage(settle));
    assert.ok(lit <= before + 1e-12);
    assert.ok(Math.abs(lit - before) < 0.02, `the light jumps at settle ${settle}`);
    before = lit;
  }
});

void test('the key comes from in front of the camera and to its left, the rim from behind him', (): void => {
  const key = cameraSide(lampOffset(WAKE_LIGHT.key, WAKE_SHOT.start.yawDegrees));
  const rim = cameraSide(lampOffset(WAKE_LIGHT.rim, WAKE_SHOT.start.yawDegrees));
  assert.ok(key.toward > 0);
  assert.ok(key.right < 0);
  assert.ok(rim.toward < 0);
  assert.ok(lampOffset(WAKE_LIGHT.key, WAKE_SHOT.start.yawDegrees).y > 0 && lampOffset(WAKE_LIGHT.rim, WAKE_SHOT.start.yawDegrees).y > 0);
});

void test('the lamps follow him, burn at their own strength where he lies and go dark at control', (): void => {
  const lights: WakeLights = createWakeLights();
  lights.update({ x: 4, z: -2 }, 0, 1, WAKE_SHOT.start.yawDegrees);
  const offset: LampOffset = lampOffset(WAKE_LIGHT.key, WAKE_SHOT.start.yawDegrees);
  const [key, rim] = lights.glows;
  assert.ok(key !== undefined && rim !== undefined);
  assert.ok(Math.abs(key.at.x - (4 + offset.x)) < 1e-9);
  assert.ok(Math.abs(key.intensity * reachShare(WAKE_LIGHT.key.distance) - WAKE_LIGHT.key.intensity) < 1e-9);
  assert.ok(Math.abs(rim.intensity * reachShare(WAKE_LIGHT.rim.distance) - WAKE_LIGHT.rim.intensity) < 1e-9);
  lights.update({ x: 4, z: -2 }, 0, 0, WAKE_SHOT.start.yawDegrees);
  assert.ok(lights.glows.every((glow: LampGlow): boolean => glow.intensity === 0));
});

void test('the lamps light him evenly from head to feet and end before the land around him', (): void => {
  const half: number = 1;
  for (const { distance } of [WAKE_LIGHT.key, WAKE_LIGHT.rim]) {
    const middle: number = reachShare(distance);
    assert.ok(Math.abs(reachShare(distance - half) / middle - 1) < 0.06);
    assert.ok(Math.abs(reachShare(distance + half) / middle - 1) < 0.06);
  }
  assert.equal(reachShare(WAKE_LIGHT.reach), 0);
  assert.equal(reachShare(WAKE_LIGHT.reach * 2), 0);
});

void test('the lamps turn with the wake camera as it pulls back, so the key keeps its side of his face', (): void => {
  const plan: ZoneWake = { still: 1.2, stir: 1.2, rise: 3.8, front: 0.18, settle: 3, hurry: 1.2 };
  assert.equal(wakeCameraYaw(plan, 0), WAKE_SHOT.start.yawDegrees);
  assert.ok(Math.abs(wakeCameraYaw(plan, wakeLength(plan)) - CAMERA.yawDegrees) < 1e-9);
  let before: number = wakeCameraYaw(plan, 0);
  for (let elapsed: number = 0; elapsed <= wakeLength(plan); elapsed += 1 / 60) {
    const yaw: number = wakeCameraYaw(plan, elapsed);
    assert.ok(Math.abs(yaw - before) < 0.5);
    before = yaw;
  }
});
