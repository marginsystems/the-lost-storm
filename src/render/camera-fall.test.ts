import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CameraFall } from './camera-fall.ts';
import { CAMERA_FALL, fallPose, stepFall, UPRIGHT } from './camera-fall.ts';

const FRAME: number = 1 / 60;

function after(from: CameraFall, seconds: number): CameraFall {
  let fall: CameraFall = from;
  for (let at: number = 0; at < seconds; at += FRAME) fall = stepFall(fall, FRAME);
  return fall;
}

void test('the camera leans in on a fallen hero, slowly at first, and settles without going past', (): void => {
  const down: CameraFall = { ...UPRIGHT, down: true };
  let last: number = 0;
  let fall: CameraFall = down;
  const first: number = stepFall(down, FRAME).share;
  for (let index: number = 0; index < 240; index += 1) {
    fall = stepFall(fall, FRAME);
    assert.ok(fall.share >= last && fall.share <= 1);
    last = fall.share;
  }
  assert.ok(first < 0.005);
  assert.ok(Math.abs(fallPose(fall).zoomScale - (1 - CAMERA_FALL.closer)) < 0.001);
  assert.ok(Math.abs(fallPose(fall).lower - CAMERA_FALL.lower) < 0.001);
});

void test('a hero who stands up again gets the usual view back faster than it left', (): void => {
  const fallen: CameraFall = after({ ...UPRIGHT, down: true }, 1.4);
  const risen: CameraFall = after({ ...fallen, down: false }, 0.8);
  assert.ok(fallen.share > 0.9);
  assert.ok(risen.share < 0.03);
  assert.ok(stepFall({ ...fallen, down: false }, FRAME).share > fallen.share - 0.03);
});

void test('a standing hero leaves the view untouched', (): void => {
  assert.deepEqual(fallPose(after(UPRIGHT, 1)), { zoomScale: 1, lower: 0 });
});
