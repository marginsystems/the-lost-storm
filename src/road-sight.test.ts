import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera } from 'three';
import type { RoadSight } from '../sim/world/road-bolts.ts';
import { ROAD_BOLTS } from '../sim/world/road-bolts.ts';
import type { ElementSize } from './render/element-size.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import { createIsoCamera } from './render/iso-camera.ts';
import { createRoadSight } from './road-sight.ts';

const DESKTOP: ElementSize = { width: 1720, height: 968 };
const SIDEWAYS: ElementSize = { width: 844, height: 390 };
const UPRIGHT: ElementSize = { width: 390, height: 844 };
const STEP: number = 0.25;

function sightOn(screen: ElementSize, zoom: number = 0): RoadSight {
  const view: PerspectiveCamera = new PerspectiveCamera(undefined, screen.width / screen.height);
  const camera: IsoCamera = createIsoCamera(view, screen);
  camera.zoomBy(zoom);
  camera.snap(0, 0);
  for (let frame: number = 0; frame < 120; frame += 1) camera.update(1 / 60, 0, 0);
  view.updateMatrixWorld();
  return createRoadSight({ camera, screen, floor: (): number => 0 });
}

function reach(sees: RoadSight, degrees: number): number {
  const turn: number = (degrees * Math.PI) / 180;
  let far: number = 0;
  while (far < 30 && sees({ x: Math.cos(turn) * (far + STEP), z: Math.sin(turn) * (far + STEP) })) far += STEP;
  return far;
}

void test('the spot under the hero is seen on every screen', (): void => {
  for (const screen of [DESKTOP, SIDEWAYS, UPRIGHT]) assert.ok(sightOn(screen)({ x: 0, z: 0 }));
});

void test('a strike straight down the screen stays clear of the bottom edge, where the longest reach would miss the screen', (): void => {
  for (const screen of [DESKTOP, SIDEWAYS, UPRIGHT]) {
    const down: number = reach(sightOn(screen), 45);
    assert.ok(down > ROAD_BOLTS.nearest && down < ROAD_BOLTS.ahead, `${screen.width}x${screen.height}: ${down}`);
  }
});

void test('an upright phone sees less of the road to the side than a desktop screen', (): void => {
  assert.ok(reach(sightOn(UPRIGHT), 0) < reach(sightOn(DESKTOP), 0));
});

void test('a player who zooms out sees further along the road', (): void => {
  assert.ok(reach(sightOn(DESKTOP, 400), 45) > reach(sightOn(DESKTOP), 45));
});
