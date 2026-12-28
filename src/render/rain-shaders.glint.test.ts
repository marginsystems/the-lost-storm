import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RING_FRAGMENT, RING_VERTEX } from './rain-shaders.ts';

void test('splash glints follow the eye and the incoming drop without dimming the impact', (): void => {
  assert.match(RING_VERTEX, /vSheen = dot\(corner, toEye\.xz .*dropVelocity\.xz\)/);
  assert.match(RING_FRAGMENT, /smoothstep\([^;]+abs\(vSheen\)\)/);
  assert.match(RING_FRAGMENT, /\(ring \+ inner\) \* glint \+ impact/);
  assert.doesNotMatch(RING_FRAGMENT, /pow\(/);
});
