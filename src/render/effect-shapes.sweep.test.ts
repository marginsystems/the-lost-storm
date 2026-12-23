import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { BLADE, slashMesh } from './effect-shapes.ts';

void test('a sweep of light eases in and out along its arc, so it never ends in a straight cut', (): void => {
  const shader: string = slashMesh(1, 2, new Color(1, 1, 1)).material.fragmentShader;
  assert.ok(shader.includes(`(1.0 - smoothstep(${BLADE.closes.toFixed(2)}, 1.0, vArc.x))`));
  assert.match(shader, /float alpha = along \* across \* ends \* uOpacity;/);
  const closes: number = BLADE.closes;
  assert.ok(closes < 0.8, 'the last stretch is long enough to read as a fade');
});
