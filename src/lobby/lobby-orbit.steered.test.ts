import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heldWhile } from '../render/paced-work.ts';
import type { FramePacer } from '../render/paced-work.ts';
import { createLobbyOrbit, grab, LOBBY_ORBIT, orbitBy, release, steered, stepOrbit, zoomBy } from './lobby-orbit.ts';
import type { LobbyOrbit } from './lobby-orbit.ts';

const FRAME: number = 1 / 60;
const NOTCH: number = 100;

function run(orbit: LobbyOrbit, seconds: number): void {
  for (let t: number = 0; t < seconds; t += FRAME) stepOrbit(orbit, FRAME);
}

function framesUntilFree(orbit: LobbyOrbit, limit: number): number {
  let frames: number = 0;
  while (steered(orbit) && frames < limit) {
    stepOrbit(orbit, FRAME);
    frames += 1;
  }
  return frames;
}

interface OrbitPacer extends FramePacer {
  frames(): number;
}

function orbitPacer(orbit: LobbyOrbit): OrbitPacer {
  let frame: number = 0;
  return {
    frames: (): number => frame,
    now: (): number => frame * FRAME * 1000,
    next(): Promise<void> {
      frame += 1;
      stepOrbit(orbit, FRAME);
      return Promise.resolve();
    },
  };
}

void test('a lobby left alone is not steered, even while it sways before the hero', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  assert.equal(steered(orbit), false);
  run(orbit, LOBBY_ORBIT.resumeAfterSeconds + 6);
  assert.notEqual(orbit.yaw.x, 0);
  assert.equal(steered(orbit), false);
});

void test('a wheel zoom steers the lobby until the zoom has settled, then lets go within a few seconds', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  zoomBy(orbit, NOTCH * LOBBY_ORBIT.zoomPerWheelPixel);
  assert.equal(steered(orbit), true);
  const frames: number = framesUntilFree(orbit, 600);
  assert.ok(frames > 10, `let go after ${String(frames)} frames`);
  assert.ok(frames < 240, `still steered after ${String(frames)} frames`);
  assert.ok(Math.abs(orbit.zoom.x - orbit.zoomTarget) <= LOBBY_ORBIT.zoomRestBelow);
});

void test('a wheel pushed past the zoom limit does not steer a lobby already resting there', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  zoomBy(orbit, -NOTCH * LOBBY_ORBIT.zoomPerWheelPixel);
  assert.equal(steered(orbit), false);
});

void test('a held drag steers the lobby, and a fling keeps steering it until the spin has died away', (): void => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  grab(orbit);
  assert.equal(steered(orbit), true);
  stepOrbit(orbit, FRAME);
  orbitBy(orbit, 40, 0, FRAME);
  stepOrbit(orbit, FRAME);
  release(orbit);
  assert.equal(steered(orbit), true);
  const frames: number = framesUntilFree(orbit, 1200);
  assert.ok(frames < 1200, 'the fling never came to rest');
  assert.equal(orbit.yaw.v, 0);
});

void test('warm-up held behind a steered lobby waits out a wheel zoom and then goes on', async (): Promise<void> => {
  const orbit: LobbyOrbit = createLobbyOrbit();
  const pacer: OrbitPacer = orbitPacer(orbit);
  const behind: FramePacer = heldWhile(pacer, (): boolean => steered(orbit));
  await behind.next();
  assert.equal(pacer.frames(), 1);
  zoomBy(orbit, NOTCH * LOBBY_ORBIT.zoomPerWheelPixel);
  await behind.next();
  assert.ok(pacer.frames() > 10, `warm went on after ${String(pacer.frames())} frames`);
  assert.equal(steered(orbit), false);
});
