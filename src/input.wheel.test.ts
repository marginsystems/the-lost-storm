import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { WHEEL_ZOOM, wheelZoomDelta } from './input.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import { ADVENTURE, CAMERA, createIsoCamera, zoomTarget } from './render/iso-camera.ts';

const PIXEL_MODE: number = 0;
const PAGE_MODE: number = 2;

const MOMENTUM = {
  firstDelta: 40,
  decay: 0.96,
  restDelta: 0.5,
  eventsPerSecond: 120,
  seconds: 3,
} as const;

interface ZoomPath {
  readonly nearest: number;
  readonly farthest: number;
  readonly reversals: number;
  readonly last: number;
}

function momentumZoom(sign: number, start: number, framesPerSecond: number): ZoomPath {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, { width: 1280, height: 720 });
  camera.snap(0, 0);
  camera.holdDistance(start);
  const focus: Vector3 = new Vector3(0, CAMERA.lookHeight, 0);
  const frameSeconds: number = 1 / framesPerSecond;
  let delta: number = MOMENTUM.firstDelta;
  let nextEvent: number = 0;
  let nearest: number = Infinity;
  let farthest: number = 0;
  let reversals: number = 0;
  let last: number = start;
  let heading: number = 0;
  for (let frame: number = 1; frame <= MOMENTUM.seconds * framesPerSecond; frame += 1) {
    const now: number = frame * frameSeconds;
    while (nextEvent < now && delta > MOMENTUM.restDelta) {
      camera.zoomBy(wheelZoomDelta(sign * delta, PIXEL_MODE));
      delta *= MOMENTUM.decay;
      nextEvent += 1 / MOMENTUM.eventsPerSecond;
    }
    camera.update(frameSeconds, 0, 0);
    const distance: number = view.position.distanceTo(focus);
    nearest = Math.min(nearest, distance);
    farthest = Math.max(farthest, distance);
    const step: number = Math.sign(distance - last);
    if (step !== 0 && heading !== 0 && step !== heading) reversals += 1;
    if (step !== 0) heading = step;
    last = distance;
  }
  return { nearest, farthest, reversals, last };
}

void test('a single wheel notch zooms exactly as before', (): void => {
  assert.equal(wheelZoomDelta(100, PIXEL_MODE), 100);
  assert.equal(wheelZoomDelta(-100, PIXEL_MODE), -100);
  assert.equal(wheelZoomDelta(4, PIXEL_MODE), 4);
});

void test('a wheel burst summed into one event during a long frame moves the zoom one bounded step, not to an end', (): void => {
  assert.equal(wheelZoomDelta(-1800, PIXEL_MODE), -WHEEL_ZOOM.mostPerEvent);
  assert.equal(wheelZoomDelta(5000, PIXEL_MODE), WHEEL_ZOOM.mostPerEvent);
  const closer: number = zoomTarget(CAMERA.distance, wheelZoomDelta(-1800, PIXEL_MODE));
  assert.ok(closer > CAMERA.minDistance);
  assert.ok(closer < CAMERA.distance);
  const adventure: number = zoomTarget(ADVENTURE.distance, wheelZoomDelta(-1800, PIXEL_MODE));
  assert.ok(adventure > CAMERA.minDistance && adventure < ADVENTURE.distance);
});

void test('every bounded step keeps the zoom factor positive', (): void => {
  assert.ok(1 - WHEEL_ZOOM.mostPerEvent * CAMERA.zoomStep > 0);
});

void test('a wheel that scrolls by lines zooms like one that scrolls by pixels', (): void => {
  assert.equal(wheelZoomDelta(3, WHEEL_ZOOM.lineMode), 3 * WHEEL_ZOOM.pixelsPerLine);
  assert.equal(wheelZoomDelta(-3, WHEEL_ZOOM.lineMode), -3 * WHEEL_ZOOM.pixelsPerLine);
  assert.equal(wheelZoomDelta(-1, PAGE_MODE), -1);
});

void test('a Magic Mouse swipe with its momentum tail glides to the zoom limit without passing it or turning back', (): void => {
  for (const framesPerSecond of [60, 4]) {
    const out: ZoomPath = momentumZoom(1, CAMERA.distance, framesPerSecond);
    assert.equal(out.reversals, 0);
    assert.ok(out.farthest <= CAMERA.maxDistance + 1e-9);
    assert.ok(Math.abs(out.last - CAMERA.maxDistance) < 1e-6);
    const closer: ZoomPath = momentumZoom(-1, CAMERA.distance, framesPerSecond);
    assert.equal(closer.reversals, 0);
    assert.ok(closer.nearest >= CAMERA.minDistance - 1e-9);
    assert.ok(Math.abs(closer.last - CAMERA.minDistance) < 1e-6);
  }
});
