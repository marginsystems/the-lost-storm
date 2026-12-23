import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gapToName, LABEL_EDGE, strayName } from './label-edge.ts';

const WIDTH: number = 180;
const HEIGHT: number = 20;

void test('a name over its person has no gap, whichever way it leans', (): void => {
  assert.equal(gapToName(600, 300, 600, 300, WIDTH, HEIGHT), 0);
  assert.equal(gapToName(600, 300, 660, 300, WIDTH, HEIGHT), 0);
  assert.equal(gapToName(600, 300, 600, 270, WIDTH, HEIGHT), 30);
  assert.equal(gapToName(600, 300, 600, 350, WIDTH, HEIGHT), 30);
});

void test('a name pushed over to someone else fades, and comes back once it is near again', (): void => {
  const far: number = gapToName(688, 141, 636, 276, WIDTH, HEIGHT);
  assert.equal(strayName(far, false, false), true);
  const near: number = gapToName(688, 141, 632, 105, WIDTH, HEIGHT);
  assert.equal(strayName(near, false, false), false);
});

void test('a name on the line between near and far keeps what it was, so it never flickers', (): void => {
  const { strayAt, strayBack }: Readonly<Record<'strayAt' | 'strayBack', number>> = LABEL_EDGE;
  const between: number = (strayAt + strayBack) / 2;
  assert.ok(strayBack < strayAt);
  assert.equal(strayName(between, false, false), false);
  assert.equal(strayName(between, false, true), true);
});

void test('the name of someone off the screen may wait at the edge', (): void => {
  assert.equal(strayName(400, true, false), false);
});
