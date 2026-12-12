import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import type { IsoCamera } from './iso-camera.ts';
import { CAMERA, createIsoCamera, zoomTarget } from './iso-camera.ts';

const VIEWPORT = { width: 1280, height: 720 } as const;

function zoomDistance(steps: number, duration: number): number {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT);
  camera.snap(0, 0);
  camera.zoomBy(-300);
  for (let i: number = 0; i < steps; i += 1) camera.update(duration / steps, 0, 0);
  return view.position.distanceTo(new Vector3(0, CAMERA.lookHeight, 0));
}

void test('zoom eases in and reaches the same position regardless of frame cadence', (): void => {
  assert.ok(CAMERA.distance - zoomDistance(1, 0.01) < zoomDistance(1, 0.01) - zoomDistance(2, 0.02));
  assert.ok(Math.abs(zoomDistance(6, 0.2) - zoomDistance(24, 0.2)) < 1e-8);
  assert.ok(Math.abs(zoomDistance(60, 1) - zoomTarget(CAMERA.distance, -300)) < 0.001);
});

void test('the wider skyline angle is reserved for pulling back past the normal camera in scenic zones', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT);
  camera.snap(0, 0);
  const start: Vector3 = view.position.clone();
  camera.update(0, 0, 0, 0, 'motion', true);
  assert.ok(view.position.equals(start));
  camera.zoomBy(400);
  for (let frame: number = 0; frame < 120; frame += 1) camera.update(1 / 60, 0, 0, 0, 'motion', true);
  const pitch = (): number => Math.asin(-view.getWorldDirection(new Vector3()).y) * 180 / Math.PI;
  assert.ok(Math.abs(pitch() - CAMERA.vistaPitch) < 0.001);
  camera.update(0, 0, 0);
  assert.ok(Math.abs(pitch() - CAMERA.pitchDegrees) < 0.001);
});

void test('a cinematic blending back to the skyline ends at the gameplay pose', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT);
  camera.snap(0, 0);
  camera.zoomBy(400);
  camera.update(0, 0, 0, 0, 'motion', true);
  camera.frame({ pose: { distance: 12, pitchDegrees: 20, yawDegrees: 10, lookHeight: 2, fitWidth: 4 }, blend: 1, swayX: 0, swayY: 0 });
  const last: Vector3 = view.position.clone();
  camera.frame(null);
  assert.ok(view.position.distanceTo(last) < 1e-8);
});
