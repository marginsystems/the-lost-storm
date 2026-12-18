import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blendedOutside, floorCover, nearOpenGround, shelfFade } from './ground-edge.ts';
import type { FloorMask } from './ground-edge.ts';

const CELL: number = 3;

function maskOf(floor: (column: number, row: number) => boolean): FloorMask {
  return { floor };
}

const westHalf: FloorMask = maskOf((column: number): boolean => column < 10);
const diagonal: FloorMask = maskOf((column: number, row: number): boolean => column + row < 20);

void test('a box sitting across a straight edge covers half its area with floor', (): void => {
  assert.ok(Math.abs(floorCover(westHalf, CELL, 30, 15, 4) - 0.5) < 1e-9);
  assert.equal(floorCover(westHalf, CELL, 10, 15, 4), 1);
  assert.equal(floorCover(westHalf, CELL, 50, 15, 4), 0);
});

void test('the outside surface grows smoothly from inside the floor out to the open ground', (): void => {
  let last: number = -1;
  for (let x: number = 20; x <= 40; x += 0.25) {
    const share: number = blendedOutside(westHalf, CELL, x, 15);
    assert.ok(share >= last - 1e-9, `share falls at x ${x}`);
    assert.ok(share - Math.max(0, last) < 0.15, `share jumps at x ${x}`);
    last = share;
  }
  assert.equal(blendedOutside(westHalf, CELL, 20, 15), 0);
  assert.equal(blendedOutside(westHalf, CELL, 40, 15), 1);
});

void test('a stepped diagonal edge blends along a straight line, not along the steps', (): void => {
  const along: number[] = [];
  for (let step: number = 0; step <= 12; step += 1) {
    const t: number = 30 + step * 0.5;
    along.push(blendedOutside(diagonal, CELL, t, 60 - t));
  }
  const spread: number = Math.max(...along) - Math.min(...along);
  assert.ok(spread < 0.05, `blend wanders by ${spread} along the diagonal`);
});

void test('the rock shelf fades out before its reach and stays whole at the floor edge', (): void => {
  const reach: number = 7.8;
  assert.equal(shelfFade(westHalf, CELL, 30, 15, reach), 1);
  assert.equal(shelfFade(westHalf, CELL, 30 + reach, 15, reach), 0);
  let last: number = 2;
  for (let x: number = 30; x <= 30 + reach; x += 0.25) {
    const fade: number = shelfFade(westHalf, CELL, x, 15, reach);
    assert.ok(fade <= last + 1e-9, `shelf grows again at x ${x}`);
    last = fade;
  }
});

void test('only floor cells beside open ground take the blend', (): void => {
  assert.equal(nearOpenGround(westHalf, 9, 5), true);
  assert.equal(nearOpenGround(westHalf, 3, 5), false);
});
