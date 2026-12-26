import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browFinish, eyeFinish, skinFinish } from './wayfarer-paint.ts';

function at(radius: number): number {
  return eyeFinish(0.518 + 0.095 * radius, 0.502).color[0];
}

function skin(x: number, y: number): number {
  return skinFinish([x, y, 77], [156, 90, 63]).roughness;
}

void test('the pupil and limbal ring remain darker than the iris and the whites', (): void => {
  assert.ok(at(0) < at(0.93));
  assert.ok(at(0.93) < at(0.62));
  assert.ok(at(0.62) < at(1.1));
  assert.ok(eyeFinish(0.518, 0.502).roughness < eyeFinish(0.94, 0.502).roughness);
});

void test('highlights favour cheekbones and lips over the jaw and brows', (): void => {
  const jaw: number = skin(48, 1620);
  assert.ok(skin(47, 1676) < jaw - 0.08);
  assert.ok(skin(7, 1620) < jaw - 0.08);
  assert.ok(skin(5, 1656) < browFinish(0.5, 0.25).roughness);
});
