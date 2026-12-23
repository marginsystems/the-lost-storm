import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hangsOver, keepBelowTop } from './label-edge.ts';
import type { ItemPoint, ViewSize } from './label-edge.ts';

const VIEW: ViewSize = { width: 1720, height: 1000 };
const WIDTH: number = 150;
const HEIGHT: number = 26;
const BLADE: ItemPoint = { x: 1230, y: 170 };

void test('a name the top of the screen pushed down still hangs over its item, so no arrow points up into the air', (): void => {
  const anchorY: number = 20;
  const pushed: number = keepBelowTop(anchorY, HEIGHT, VIEW);
  assert.ok(pushed > anchorY);
  assert.equal(hangsOver(BLADE.x + 18, pushed, WIDTH, anchorY, BLADE), true);
});

void test('a name moved to the side, under its item or far above it no longer hangs over it', (): void => {
  assert.equal(hangsOver(BLADE.x + WIDTH, 100, WIDTH, 100, BLADE), false);
  assert.equal(hangsOver(BLADE.x, BLADE.y + 30, WIDTH, 100, BLADE), false);
  assert.equal(hangsOver(BLADE.x, 40, WIDTH, 100, BLADE), false);
});
