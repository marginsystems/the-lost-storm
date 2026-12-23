import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLobbyOrbit, grab, LOBBY_ORBIT, orbitBy, release, stepOrbit, zoomBy } from './lobby-orbit.ts';
import type { LobbyOrbit } from './lobby-orbit.ts';

const FRAME: number = 1 / 60;

function run(orbit: LobbyOrbit, seconds: number): void {
  for (let t: number = 0; t < seconds; t += FRAME) stepOrbit(orbit, FRAME);
}

void test('left alone, the camera sways before the hero and always sees his face', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  let least: number = 0;
  let most: number = 0;
  for (let t: number = 0; t < LOBBY_ORBIT.swaySeconds * 3; t += FRAME) {
    stepOrbit(orbit, FRAME);
    least = Math.min(least, orbit.yaw.x);
    most = Math.max(most, orbit.yaw.x);
  }
  assert.ok(most <= LOBBY_ORBIT.swayRadians * 1.02 && least >= -LOBBY_ORBIT.swayRadians * 1.02, `swayed from ${least.toFixed(2)} to ${most.toFixed(2)}`);
  assert.ok(most > LOBBY_ORBIT.swayRadians * 0.9 && least < -LOBBY_ORBIT.swayRadians * 0.9, `swayed from ${least.toFixed(2)} to ${most.toFixed(2)}`);
});

void test('a drag holds the view it found for a while, then the camera comes round to the front again by the short way', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  run(orbit, 6);
  grab(orbit);
  orbitBy(orbit, -(Math.PI * 0.9 - orbit.yaw.x) / LOBBY_ORBIT.radiansPerPixel, 0, FRAME);
  run(orbit, 0.3);
  release(orbit);
  const left: number = orbit.yaw.x;
  run(orbit, LOBBY_ORBIT.resumeAfterSeconds - 1);
  assert.equal(orbit.yaw.x, left);
  let last: number = left;
  for (let t: number = 0; t < 9; t += FRAME) {
    stepOrbit(orbit, FRAME);
    assert.ok(Math.abs(orbit.yaw.x) <= Math.abs(left) + 1e-9 && Math.abs(orbit.yaw.x - last) < 0.03, `turned ${(orbit.yaw.x - last).toFixed(3)} in a frame at ${orbit.yaw.x.toFixed(2)}`);
    last = orbit.yaw.x;
  }
  assert.ok(Math.abs(orbit.yaw.x) <= LOBBY_ORBIT.swayRadians * 1.02, `rested at ${orbit.yaw.x.toFixed(2)}`);
});

void test('with reduced motion the camera stands still until it is dragged, and stays where the drag left it', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  for (let t: number = 0; t < LOBBY_ORBIT.swaySeconds; t += FRAME) stepOrbit(orbit, FRAME, true);
  assert.equal(orbit.yaw.x, 0);
  grab(orbit);
  orbitBy(orbit, -100, 0, FRAME);
  stepOrbit(orbit, LOBBY_ORBIT.flingStillSeconds * 2, true);
  release(orbit);
  const left: number = orbit.yaw.x;
  for (let t: number = 0; t < LOBBY_ORBIT.swaySeconds; t += FRAME) stepOrbit(orbit, FRAME, true);
  assert.equal(orbit.yaw.x, left);
});

void test('a quick drag flings the camera on and friction brings it to rest; a drag that stopped before letting go does not fling', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  grab(orbit);
  orbitBy(orbit, -40, 0, FRAME);
  release(orbit);
  assert.ok(orbit.yaw.v > 1, `fling ${orbit.yaw.v.toFixed(2)} rad/s`);
  assert.ok(orbit.yaw.v <= LOBBY_ORBIT.flingMaxSpeed);
  run(orbit, 3);
  assert.equal(orbit.yaw.v, 0);
  grab(orbit);
  orbitBy(orbit, -40, 0, FRAME);
  run(orbit, 0.3);
  release(orbit);
  assert.equal(orbit.yaw.v, 0);
});

void test('the camera never moves more than a small step in one frame while swaying or flung', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  let last = stepOrbit(orbit, FRAME);
  let jump: number = 0;
  for (let t: number = 0; t < 20; t += FRAME) {
    const view = stepOrbit(orbit, FRAME);
    jump = Math.max(jump, Math.hypot(view.x - last.x, view.y - last.y, view.z - last.z));
    last = view;
  }
  assert.ok(jump < 0.03, `moved ${jump.toFixed(4)} m in a frame`);
});

void test('zoom springs toward its target within the near and far framing', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  zoomBy(orbit, 5);
  assert.equal(orbit.zoomTarget, 1);
  run(orbit, 3);
  assert.ok(Math.abs(stepOrbit(orbit, FRAME).zoom - 1) < 0.01);
  zoomBy(orbit, -5);
  assert.equal(orbit.zoomTarget, 0);
});

void test('the fling follows the speed of the whole drag, not one jittery last pointer sample', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  grab(orbit);
  for (let sample: number = 0; sample < 6; sample += 1) orbitBy(orbit, -10, 0, FRAME);
  const steady: number = orbit.yaw.v;
  orbitBy(orbit, -2, 0, 0.001);
  assert.ok(orbit.yaw.v < LOBBY_ORBIT.flingMaxSpeed * 0.6, `a 2 px nudge took the fling to ${orbit.yaw.v.toFixed(2)} rad/s`);
  orbitBy(orbit, -10, 0, 0);
  assert.ok(orbit.yaw.v > steady * 0.5, `a move sharing the last timestamp dropped the fling to ${orbit.yaw.v.toFixed(2)} rad/s`);
  release(orbit);
  assert.ok(orbit.yaw.v > 0.5);
});
