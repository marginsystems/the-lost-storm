import assert from 'node:assert/strict';
import { test } from 'node:test';
import { landsHard, NUMBER_THROW, numberThrow } from './number-throw.ts';

void test('a number flies the way the blow went on screen, and always up', (): void => {
  for (const heading of [2, 10, 60]) {
    for (const roll of [0, 0.5, 1]) {
      const right = numberThrow(heading, 0, roll);
      const left = numberThrow(-heading, 0, roll);
      assert.ok(right.x > 0 && left.x < 0, `${heading} ${roll}: ${right.x} ${left.x}`);
      assert.ok(right.y < 0 && left.y < 0);
    }
  }
});

void test('a heavy blow throws its number further and higher than a light one', (): void => {
  const light = numberThrow(60, 0, 0.5);
  const heavy = numberThrow(60, 1, 0.5);
  assert.ok(heavy.x > light.x * 1.5);
  assert.ok(heavy.y < light.y);
});

void test('a blow straight at the camera only lifts the number', (): void => {
  assert.equal(numberThrow(0, 1, 0.5).x, 0);
});

void test('the heavy look is for heavy blows, never for gold or healing', (): void => {
  assert.equal(landsHard(undefined), false);
  assert.equal(landsHard({ x: 0, z: 1, weight: 0 }), false);
  assert.equal(landsHard({ x: 0, z: 1, weight: NUMBER_THROW.hardFrom }), true);
});
