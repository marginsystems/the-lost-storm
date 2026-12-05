import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import type { IsoCamera } from './iso-camera.ts';
import { CAMERA, createIsoCamera, zoomTarget } from './iso-camera.ts';

const VIEWPORT = { width: 1280, height: 720 } as const;

function followSteadyMovement(intervals: readonly number[], sample: 'motion' | 'framing' = 'motion'): Vector3 {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT);
  camera.snap(0, 0);
  camera.update(0, 0, 0, 0, sample);
  let elapsed: number = 0;
  for (let frame: number = 0; frame < 80; frame += 1) {
    for (const dt of intervals) {
      elapsed += dt;
      camera.update(dt, 4 * elapsed, 3 * elapsed, elapsed, sample);
    }
  }
  return view.position;
}

void test('a wheel turn scales the wanted distance by the zoom step', (): void => {
  assert.ok(Math.abs(zoomTarget(CAMERA.distance, 50) - CAMERA.distance * (1 + 50 * CAMERA.zoomStep)) < 1e-9);
});

void test('zooming out as far as the wheel goes stops at the farthest view, which is 32', (): void => {
  assert.equal(zoomTarget(CAMERA.distance, 100000), 32);
  assert.equal(zoomTarget(32, 1), 32);
});

void test('zooming in as far as the wheel goes stops at the nearest view', (): void => {
  assert.equal(zoomTarget(CAMERA.distance, -100000), CAMERA.minDistance);
});

void test('the camera stays the same distance behind steady movement across uneven frame intervals', (): void => {
  const even: Vector3 = followSteadyMovement([1 / 60, 1 / 60, 1 / 60, 1 / 60]);
  const uneven: Vector3 = followSteadyMovement([1 / 60, 3 / 60]);
  assert.ok(even.distanceTo(uneven) < 1e-9, `camera position changed by ${String(even.distanceTo(uneven))} metres`);
});

void test('continuous duel framing keeps the same lag across uneven frame intervals', (): void => {
  const even: Vector3 = followSteadyMovement([1 / 60, 1 / 60, 1 / 60, 1 / 60], 'framing');
  const uneven: Vector3 = followSteadyMovement([1 / 60, 3 / 60], 'framing');
  assert.ok(even.distanceTo(uneven) < 1e-9);
});

void test('a target jump gets the full first-frame follow and becomes the next motion sample', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT);
  camera.snap(0, 0);
  const before: Vector3 = view.position.clone();
  const jump: Vector3 = new Vector3(7.5, 1, -2);
  const dt: number = 1 / 60;
  camera.update(dt, jump.x, jump.z, jump.y, 'step');
  assert.ok(view.position.distanceTo(before.clone().addScaledVector(jump, 1 - Math.exp(-CAMERA.followRate * dt))) < 1e-9);
  camera.update(dt, jump.x, jump.z, jump.y);
  assert.ok(view.position.distanceTo(before.clone().addScaledVector(jump, 1 - Math.exp(-CAMERA.followRate * dt * 2))) < 1e-9);
});

void test('switching to or from the framing target uses the current sample immediately', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT);
  camera.snap(0, 0);
  const beforeX: number = view.position.x;
  const dt: number = 1 / 60;
  const follow: number = 1 - Math.exp(-CAMERA.followRate * dt);
  camera.update(dt, 8, 0, 0, 'framing');
  assert.ok(Math.abs(view.position.x - beforeX - 8 * follow) < 1e-9);
  camera.update(dt, 0, 0);
  assert.ok(Math.abs(view.position.x - beforeX - 8 * follow * (1 - follow)) < 1e-9);
});

void test('a world shift moves the camera and its follow target together', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const shiftedView: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT);
  const shifted: IsoCamera = createIsoCamera(shiftedView, VIEWPORT);
  camera.snap(0, 0);
  shifted.snap(0, 0);
  camera.update(1 / 60, 0.08, 0.03);
  shifted.update(1 / 60, 0.08, 0.03);
  const offset: Vector3 = new Vector3(40, 0, -20);
  shifted.shift(offset.x, offset.z);
  camera.update(1 / 30, 0.24, 0.09);
  shifted.update(1 / 30, 0.24 + offset.x, 0.09 + offset.z);
  assert.ok(shiftedView.position.distanceTo(view.position.clone().add(offset)) < 1e-9);
  shifted.snap(0.24, 0.09);
  camera.snap(0.24, 0.09);
  camera.update(1 / 60, 0.32, 0.12);
  shifted.update(1 / 60, 0.32, 0.12);
  assert.ok(shiftedView.position.distanceTo(view.position) < 1e-9);
});
