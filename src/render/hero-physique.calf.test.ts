import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, SkinnedMesh } from 'three';
import { DEFAULT_PROPORTIONS } from '../../sim/appearance.ts';
import { must } from '../../test/support.ts';
import { createHeroPhysique } from './hero-physique.ts';

void test('the strongest calf contour sits above mid-shin and tapers to both joints', (): void => {
  const source = new BufferGeometry();
  const heights: number[] = [0.18, 0.295, 0.378, 0.46, 0.51];
  const positions = new BufferAttribute(new Float32Array(heights.flatMap((y: number): number[] => [0.155, y, -0.14])), 3);
  const hero = must(createHeroPhysique('man', DEFAULT_PROPORTIONS, true), 'Traveller');
  const leg = new SkinnedMesh(source.setAttribute('position', positions));
  hero.attach(leg);
  const shaped = leg.geometry.getAttribute('position');
  const gain = (i: number): number => shaped.getX(i) - positions.getX(i);
  assert.equal(gain(0), 0);
  assert.ok(gain(1) > 0 && gain(1) < gain(2));
  assert.ok(gain(2) > 0.0045 && gain(2) < 0.0055);
  assert.ok(gain(3) > 0 && gain(3) < gain(2));
  assert.equal(gain(4), 0);
  assert.ok(shaped.getZ(2) < positions.getZ(2) - 0.006);
  hero.dispose();
  source.dispose();
});
