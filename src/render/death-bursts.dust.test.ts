import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { FALL, plainFallColor } from './death-bursts.ts';

const TAKER: Color = new Color('#d08a5a');

function warmth(color: Color): number {
  return color.r / color.b;
}

void test('an ordinary kill lifts pale dust off the floor instead of lighting it orange like fire', (): void => {
  const plain: Color = plainFallColor(TAKER, 0);
  assert.ok(warmth(plain) < warmth(TAKER) / 2);
  assert.ok(plain.r < TAKER.r / 2);
  assert.ok(warmth(plain) < warmth(new Color(FALL.emberTint)) / 10);
});

void test('a blow far past the monster life still lights the floor in the monster own colour', (): void => {
  const huge: Color = plainFallColor(TAKER, 1);
  assert.ok(Math.abs(huge.r - TAKER.r) < 1e-6 && Math.abs(huge.b - TAKER.b) < 1e-6);
  assert.ok(plainFallColor(TAKER, 0.5).r > plainFallColor(TAKER, 0).r);
});
