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
