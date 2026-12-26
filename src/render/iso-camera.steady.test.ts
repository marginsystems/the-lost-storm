import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Quaternion } from 'three';
import { PerspectiveCamera } from 'three';
import type { IsoCamera } from './iso-camera.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';

const VIEWPORT = { width: 1280, height: 720 } as const;
const FRAME: number = 1 / 60;

function turnOf(view: PerspectiveCamera): string {
  return view.matrixWorldInverse.elements.filter((_value: number, at: number): boolean => at < 12).join(',');
}

function turnsWhile(move: (camera: IsoCamera, frame: number) => void): Set<string> {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT, (): boolean => false);
  camera.snap(31.7, 18.3);
  const turns: Set<string> = new Set<string>();
  for (let frame: number = 0; frame < 240; frame += 1) {
    move(camera, frame);
    turns.add(turnOf(view));
  }
  return turns;
}

void test('the view turns by not one bit while the camera follows a hero who runs, so a light\'s direction is sent once', (): void => {
  const turns: Set<string> = turnsWhile((camera: IsoCamera, frame: number): void => camera.update(FRAME, 31.7 + 0.071 * frame, 18.3 - 0.053 * frame, Math.sin(frame) * 0.1));
  assert.equal(turns.size, 1);
});

void test('a hit that kicks the camera moves it without turning it', (): void => {
  const turns: Set<string> = turnsWhile((camera: IsoCamera, frame: number): void => {
    if (frame === 20) camera.punch(1, 0, 1);
    if (frame === 40) camera.addTrauma(1);
    camera.update(FRAME, 31.7, 18.3);
  });
  assert.equal(turns.size, 1);
});

void test('a view that really turns is followed on every frame and never lags by more than the noise', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, VIEWPORT, (): boolean => false);
  camera.snap(4, 9);
  const turns: Set<string> = new Set<string>();
  const wanted: PerspectiveCamera = new PerspectiveCamera();
  for (let frame: number = 1; frame <= 120; frame += 1) {
    const yawDegrees: number = 10 + frame * 0.05;
    camera.frame({ pose: { distance: 12, pitchDegrees: 20, yawDegrees, lookHeight: 1, fitWidth: 0 }, blend: 0, swayX: 0, swayY: 0 });
    camera.update(FRAME, 4, 9);
    turns.add(turnOf(view));
    const yaw: number = (yawDegrees * Math.PI) / 180;
    const pitch: number = (20 * Math.PI) / 180;
    wanted.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    wanted.lookAt(0, 0, 0);
    const lag: Quaternion = wanted.quaternion;
    for (const [is, was] of [[view.quaternion.x, lag.x], [view.quaternion.y, lag.y], [view.quaternion.z, lag.z], [view.quaternion.w, lag.w]] as const) assert.ok(Math.abs(is - was) <= CAMERA.turnNoise * 2);
  }
  assert.equal(turns.size, 120);
});
