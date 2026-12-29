import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector4 } from 'three';
import { createLensPass, createLensState, LENS, lensStretch } from './lens-water.ts';

void test('the lens keeps visible drops and their stretch in order and ignores stale slots', (): void => {
  const lens = createLensPass();
  const state = createLensState();
  const first = state.drops[2];
  const last = state.drops.at(-1);
  assert.ok(first && last);
  try {
    Object.assign(first, { alive: true, x: 0.3, age: 1, life: 8, size: LENS.minSize });
    Object.assign(last, { alive: true, x: 0.8, age: 1, life: 9, speed: LENS.runMax, size: LENS.maxSize });
    lens.update(state, 2, 0);
    const uniforms = lens.pass.uniforms;
    const count = (): unknown => uniforms['uDropCount']?.value;
    assert.equal(count(), 2);
    const drops: unknown = uniforms['uDrops']?.value;
    const stretch: unknown = uniforms['uStretch']?.value;
    assert.ok(Array.isArray(drops) && Array.isArray(stretch));
    assert.deepEqual(drops.slice(0, 2), [new Vector4(first.x, 0, first.size, 1), new Vector4(last.x, 0, last.size, 1)]);
    first.alive = false;
    lens.update(state, 2, 0);
    assert.equal(count(), 1);
    assert.deepEqual(drops[0], new Vector4(last.x, 0, last.size, 1));
    assert.equal(stretch[0], lensStretch(last));
    last.age = last.life;
    lens.update(state, 2, 0);
    assert.equal(count(), 0);
  } finally {
    lens.dispose();
  }
});
