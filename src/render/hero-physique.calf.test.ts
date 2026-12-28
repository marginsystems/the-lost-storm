import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, SkinnedMesh } from 'three';
import { DEFAULT_PROPORTIONS } from '../../sim/appearance.ts';
import { must } from '../../test/support.ts';
import { createHeroPhysique } from './hero-physique.ts';

void test('the Traveller trims the widest part of the calf and blends into the knee and boot', (): void => {
  const source = new BufferGeometry();
  const heights: number[] = [0.18, 0.295, 0.378, 0.46, 0.51];
  const positions = new BufferAttribute(new Float32Array(heights.flatMap((y: number): number[] => [0.155, y, -0.14])), 3);
  const hero = must(createHeroPhysique('man', DEFAULT_PROPORTIONS, true), 'Traveller');
  const leg = new SkinnedMesh(source.setAttribute('position', positions));
  hero.attach(leg);
  const shaped = leg.geometry.getAttribute('position');
  const taper = (i: number): number => positions.getX(i) - shaped.getX(i);
  assert.ok(taper(1) > 0 && taper(1) < taper(2));
  assert.ok(taper(2) > 0.0035 && taper(2) < 0.0045);
  assert.ok(taper(3) > 0 && taper(3) < taper(2));
  const rear: number = shaped.getZ(2) - positions.getZ(2);
  assert.ok(rear > 0.005 && rear < 0.0065);
  const neutral = shaped.array.slice();
  hero.set({ ...DEFAULT_PROPORTIONS, legs: 0 });
  for (let legs: number = 1; legs <= 100; legs += 1) {
    const previous = shaped.clone();
    hero.set({ ...DEFAULT_PROPORTIONS, legs });
    for (const i of [1, 2, 3]) {
      assert.ok(shaped.getX(i) > previous.getX(i));
      assert.ok(shaped.getZ(i) < previous.getZ(i));
    }
    assert.equal(taper(0), 0);
    assert.equal(shaped.getZ(0), positions.getZ(0));
  }
  assert.ok(taper(2) < -0.007 && taper(2) > -0.008);
  hero.set(DEFAULT_PROPORTIONS);
  assert.deepEqual(shaped.array, neutral);
  assert.equal(taper(4), 0);
  assert.equal(shaped.getZ(4), positions.getZ(4));
  hero.dispose();
  source.dispose();
});
