import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Matrix4, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { HIT_BURST } from './hit-burst.ts';
import { CAMERA } from './iso-camera.ts';
import { PARTICLES } from './particles.ts';

const SHOWN = { reach: 0.9, steps: 12, height: 540, points: 520 } as const;

function lookingAt(pitchDegrees: number): PerspectiveCamera {
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, 1.78, 1, 220);
  const pitch: number = (pitchDegrees * Math.PI) / 180;
  camera.position.set(0, Math.sin(pitch) * CAMERA.distance, Math.cos(pitch) * CAMERA.distance);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

function floorDepth(camera: PerspectiveCamera, onScreen: Vector4): number {
  const through: Vector3 = new Vector3(onScreen.x / onScreen.w, onScreen.y / onScreen.w, 0.5).unproject(camera);
  const away: Vector3 = through.sub(camera.position);
  const floor: Vector3 = camera.position.clone().addScaledVector(away, -camera.position.y / away.y);
  return floor.project(camera).z;
}

function sunk(camera: PerspectiveCamera, height: number, half: number, nearerAt: (up: number) => number): number {
  const view: Matrix4 = camera.matrixWorldInverse;
  let below: number = 0;
  for (let step: number = 0; step <= SHOWN.steps; step += 1) {
    const up: number = ((step / SHOWN.steps) * 2 - 1) * SHOWN.reach;
    const seen: Vector3 = new Vector3(0, height, 0).applyMatrix4(view);
    seen.y += up * half;
    const drawn: Vector4 = new Vector4(seen.x, seen.y, seen.z, 1).applyMatrix4(camera.projectionMatrix);
    const leaned: Vector4 = new Vector4(seen.x, seen.y, seen.z + nearerAt(up), 1).applyMatrix4(camera.projectionMatrix);
    if (leaned.z / leaned.w > floorDepth(camera, drawn)) below += 1;
  }
  return below;
}

void test('a cloud of dust at any height rolls over the floor instead of ending in a straight line', (): void => {
  for (const pitch of [CAMERA.pitchDegrees, CAMERA.vistaPitch]) {
    const camera: PerspectiveCamera = lookingAt(pitch);
    for (const height of [0.03, 0.12, 0.4]) {
      for (const half of [0.3, 0.7, 1.4]) {
        assert.equal(sunk(camera, height, half, (up: number): number => half * (0.5 - 0.5 * up) * HIT_BURST.puffLean), 0, `${pitch} ${height} ${half}`);
      }
    }
    assert.ok(sunk(camera, 0.12, 0.7, (): number => 0) > 0);
  }
});

void test('a soft point of light near the floor keeps its lower half', (): void => {
  const camera: PerspectiveCamera = lookingAt(CAMERA.pitchDegrees);
  const pixel: number = (2 * Math.tan((CAMERA.fov * Math.PI) / 360)) / SHOWN.height;
  for (const size of [0.2, 0.6, 1.2]) {
    const half: number = (size * SHOWN.points * pixel) / 2;
    assert.equal(sunk(camera, 0.1, half, (): number => size * PARTICLES.lean), 0, String(size));
  }
});
