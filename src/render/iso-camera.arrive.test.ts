import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import type { IsoCamera } from './iso-camera.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';

const VIEWPORT = { width: 1280, height: 720 } as const;
const FRAME: number = 1 / 60;

interface Rig {
  readonly camera: IsoCamera;
  readonly reach: () => number;
}

function rig(reduced: boolean = false): Rig {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT, (): boolean => reduced);
  camera.snap(0, 0);
  return { camera, reach: (): number => view.position.distanceTo(new Vector3(0, CAMERA.lookHeight, 0)) };
}

void test('an arrival opens close on the hero and eases back to the play distance without a jump', (): void => {
  const { camera, reach } = rig();
  camera.arrive();
  camera.update(0, 0, 0);
  assert.ok(Math.abs(reach() - CAMERA.distance * (1 - CAMERA.arrival.nearer)) < 1e-6);
  let before: number = reach();
  for (let frame: number = 0; frame < 150; frame += 1) {
    camera.update(FRAME, 0, 0);
    const now: number = reach();
    assert.ok(now >= before && now - before < 0.12, `${before} ${now}`);
    before = now;
  }
  assert.ok(CAMERA.distance - before < 0.02);
});

void test('the pull back takes the same time at any frame rate', (): void => {
  const slow: Rig = rig();
  const fast: Rig = rig();
  slow.camera.arrive();
  fast.camera.arrive();
  for (let frame: number = 0; frame < 12; frame += 1) slow.camera.update(1 / 30, 0, 0);
  for (let frame: number = 0; frame < 48; frame += 1) fast.camera.update(1 / 120, 0, 0);
  assert.ok(Math.abs(slow.reach() - fast.reach()) < 1e-6);
});

void test('a waking shot and reduced motion both keep their own distance', (): void => {
  const still: Rig = rig(true);
  still.camera.arrive();
  still.camera.update(FRAME, 0, 0);
  assert.ok(Math.abs(still.reach() - CAMERA.distance) < 1e-6);
  const shown: Rig = rig();
  const shot = { pose: { distance: 6, pitchDegrees: CAMERA.pitchDegrees, yawDegrees: CAMERA.yawDegrees, lookHeight: CAMERA.lookHeight, fitWidth: 0.1 }, blend: 0, swayX: 0, swayY: 0 };
  shown.camera.frame(shot);
  const own: number = shown.reach();
  shown.camera.arrive();
  shown.camera.frame(shot);
  assert.ok(Math.abs(shown.reach() - own) < 1e-6);
});

void test('a shot that ends early hands over at the play distance: no arrival is left to jump in', (): void => {
  const shot = { pose: { distance: 6, pitchDegrees: CAMERA.pitchDegrees, yawDegrees: CAMERA.yawDegrees, lookHeight: CAMERA.lookHeight, fitWidth: 0.1 }, blend: 1, swayX: 0, swayY: 0 };
  const before: Rig = rig();
  before.camera.arrive();
  before.camera.frame(shot);
  const during: Rig = rig();
  during.camera.frame(shot);
  during.camera.arrive();
  for (const { camera, reach } of [before, during]) {
    camera.update(FRAME, 0, 0);
    camera.frame(null);
    camera.update(FRAME, 0, 0);
    assert.ok(Math.abs(reach() - CAMERA.distance) < 1e-6, String(reach()));
  }
});
