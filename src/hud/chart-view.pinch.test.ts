import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toMap } from './atlas-view.ts';
import type { AtlasFrame, AtlasView, Pinch, ScreenPoint } from './atlas-view.ts';
import { fitScale, frameChart, pinchChart } from './chart-view.ts';

const PHONE: AtlasFrame = { width: 390, height: 640, mapWidth: 3000, mapHeight: 2800 };

function near(left: ScreenPoint, right: ScreenPoint): void {
  assert.ok(Math.hypot(left.x - right.x, left.y - right.y) < 1e-6, `${JSON.stringify(left)} is not ${JSON.stringify(right)}`);
}

void test('two fingers that slide together carry the skill tree with them and keep its size', (): void => {
  const view: AtlasView = frameChart(PHONE, [{ x: 1500, y: 1400 }]);
  const from: Pinch = { a: { x: 120, y: 300 }, b: { x: 260, y: 300 } };
  const to: Pinch = { a: { x: 160, y: 270 }, b: { x: 300, y: 270 } };
  const moved: AtlasView = pinchChart(view, PHONE, from, to);
  assert.ok(Math.abs(moved.scale - view.scale) < 1e-9);
  near(toMap(moved, PHONE, { x: 230, y: 270 }), toMap(view, PHONE, { x: 190, y: 300 }));
});

void test('spreading two fingers zooms around the place between them', (): void => {
  const view: AtlasView = frameChart(PHONE, [{ x: 1500, y: 1400 }]);
  const from: Pinch = { a: { x: 150, y: 200 }, b: { x: 250, y: 200 } };
  const to: Pinch = { a: { x: 100, y: 200 }, b: { x: 300, y: 200 } };
  const wider: AtlasView = pinchChart(view, PHONE, from, to);
  assert.ok(Math.abs(wider.scale - view.scale * 2) < 1e-9);
  near(toMap(wider, PHONE, { x: 200, y: 200 }), toMap(view, PHONE, { x: 200, y: 200 }));
});

void test('a pinch stops at the whole tree, and fingers on one spot change nothing', (): void => {
  const view: AtlasView = frameChart(PHONE, [{ x: 1500, y: 1400 }]);
  const wide: Pinch = { a: { x: 10, y: 200 }, b: { x: 380, y: 200 } };
  const tight: Pinch = { a: { x: 194, y: 200 }, b: { x: 196, y: 200 } };
  assert.equal(pinchChart(view, PHONE, wide, tight).scale, fitScale(PHONE));
  const spot: Pinch = { a: { x: 200, y: 200 }, b: { x: 200, y: 200 } };
  assert.equal(pinchChart(view, PHONE, spot, spot).scale, view.scale);
});
