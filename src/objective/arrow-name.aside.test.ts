import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Rect } from './arrow-geometry.ts';
import type { NameBox } from './arrow-name.ts';
import { ARROW_NAME, stepsAside } from './arrow-name.ts';

const BOX: NameBox = { width: 120, height: 24 };
const SPOT = { x: 300, y: 200 };

function shirtAt(left: number, top: number): Rect {
  return { left, top, right: left + 90, bottom: top + 22 };
}

void test('the name at the arrow steps aside while it would cover the name of an item, and only then', (): void => {
  assert.equal(stepsAside(SPOT, BOX, [], false), false);
  assert.equal(stepsAside(SPOT, BOX, [shirtAt(100, 180), shirtAt(280, 190)], false), true);
  assert.equal(stepsAside(SPOT, BOX, [shirtAt(361, 180), shirtAt(280, 201), shirtAt(280, 153)], false), false);
});

void test('it comes back only once there is a little room, so it does not flicker beside an item it passes', (): void => {
  const beside: number = SPOT.x + BOX.width / 2 + ARROW_NAME.clearBy / 2;
  assert.equal(stepsAside(SPOT, BOX, [shirtAt(beside, 180)], false), false);
  assert.equal(stepsAside(SPOT, BOX, [shirtAt(beside, 180)], true), true);
  assert.equal(stepsAside(SPOT, BOX, [shirtAt(beside + ARROW_NAME.clearBy, 180)], true), false);
});
