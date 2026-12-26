import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expression, gaze, irisUV, restPoint, type Point } from './wayfarer-sculpt.ts';

void test('lids meet over each eye and keep the lash line on the outside', (): void => {
  for (const sign of [-1, 1]) {
    const upper: Point = restPoint([34 * sign, 1702, 81], 'skin');
    const lower: Point = restPoint([34 * sign, 1692, 80], 'skin');
    const top: Point = expression(upper, 'skin', 'close_eyes');
    const bottom: Point = expression(lower, 'skin', 'close_eyes');
    const lash: Point = expression(upper, 'lash', 'close_eyes');
    assert.ok(top[1] <= bottom[1] && top[1] > bottom[1] - 1);
    assert.ok(top[2] > 80.92 && bottom[2] > 80.92);
    assert.ok(lash[2] > top[2]);
    assert.ok(Math.abs(lash[1] - top[1]) < 1);
    const orbital: Point = [55 * sign, 1700, 68];
    assert.deepEqual(expression(orbital, 'skin', 'close_eyes'), orbital);
  }
});

void test('a glance rotates both eyes in concert while the pupil stays centred in its atlas', (): void => {
  for (const sign of [-1, 1]) {
    const front: Point = [33.776 * sign, 1698.57, 80.92];
    const [u, v] = irisUV([32.826 * sign, 1697.77, 80.92]);
    assert.ok(Math.abs(u - 0.518) < 1e-6 && Math.abs(v - 0.502) < 1e-6);
    const [x, y, z]: Point = gaze(front, 'eyes_look_left');
    assert.ok(x > front[0] && z < front[2] && y === front[1]);
    assert.ok(Math.abs(Math.hypot(x - front[0], z - 65.96) - 14.96) < 1e-6);
    assert.deepEqual(expression(front, 'eye', 'close_eyes'), front);
  }
});

void test('the jaw broadens on both sides without moving the neck or disturbing the lip line in combat', (): void => {
  for (const sign of [-1, 1]) {
    const jaw: Point = restPoint([49 * sign, 1613, 50], 'skin');
    const chin: Point = restPoint([22 * sign, 1592, 70], 'skin');
    const neck: Point = [40 * sign, 1580, -10];
    assert.ok(jaw[0] * sign > 53 && jaw[1] < 1613);
    assert.ok(chin[0] * sign > 25 && chin[1] < 1590);
    assert.deepEqual(restPoint(neck, 'skin'), neck);
    const lip: Point = restPoint([24 * sign, 1624, 82], 'skin');
    const firm: Point = expression(lip, 'skin', 'serious');
    assert.ok(firm[1] < lip[1] && firm[1] > lip[1] - 1);
  }
});
