import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { wakeLength } from '../../sim/world/wake.ts';
import { CAMERA } from '../render/iso-camera.ts';
import { firstWake, WAKE_ARCH, WAKE_MIST, wakeAirAfter } from './wake-reveal.ts';

void test('the wake reveal is reserved for the first wake before the journal', (): void => {
  const world: World = createWorld(loadContent(), { seed: 18, save: null, opening: true });
  const wake = world.wake;
  assert.ok(wake !== null);
  assert.equal(firstWake(world), true);
  assert.ok(wakeLength(wake.plan) < 3.6);
  world.player.flags['next_count'] = 'flashed';
  assert.equal(firstWake(world), false);
  delete world.player.flags['next_count'];
  world.wake = null;
  assert.equal(firstWake(world), false);
});

void test('the clearing of the wake holds for the first steps and then lets the mist close in', (): void => {
  assert.equal(wakeAirAfter(0), 1);
  assert.equal(wakeAirAfter(WAKE_MIST.hold), 1);
  assert.equal(wakeAirAfter(WAKE_MIST.hold + WAKE_MIST.fade / 2), 0.5);
  assert.equal(wakeAirAfter(WAKE_MIST.hold + WAKE_MIST.fade), 0);
});

void test('the arch goes only once it stands past the farthest corner of a wide screen with the camera drawn all the way back', (): void => {
  const radians: number = Math.PI / 180;
  const archHalf: number = 3;
  const widest: number = 21 / 9;
  const height: number = CAMERA.maxDistance * Math.sin(CAMERA.pitchDegrees * radians) + CAMERA.lookHeight;
  const back: number = CAMERA.maxDistance * Math.cos(CAMERA.pitchDegrees * radians);
  const ahead: number = height / Math.tan((CAMERA.pitchDegrees - CAMERA.fov / 2) * radians);
  const depth: number = height * Math.sin(CAMERA.pitchDegrees * radians) + ahead * Math.cos(CAMERA.pitchDegrees * radians);
  const across: number = depth * Math.tan((CAMERA.fov / 2) * radians) * widest;
  const corner: number = Math.hypot(across, ahead - back);
  assert.ok(WAKE_ARCH.leave > corner + archHalf, `the corner is ${corner.toFixed(1)} m away`);
});
