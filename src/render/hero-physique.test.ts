import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, SkinnedMesh } from 'three';
import { DEFAULT_PROPORTIONS } from '../../sim/appearance.ts';
import { must } from '../../test/support.ts';
import { createHeroPhysique } from './hero-physique.ts';

function sleeves(): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0.38, 1.455, 0, -0.38, 1.455, 0, 0.7, 1.455, 0]), 3));
  geometry.setIndex([0, 1, 2]);
  return geometry;
}

void test('only the male hero shares a shaped default and dropping one outfit keeps the others intact', (): void => {
  assert.equal(createHeroPhysique('man', undefined, false), null);
  assert.equal(createHeroPhysique('mage', undefined, false), null);
  const source: BufferGeometry = sleeves();
  const a: SkinnedMesh = new SkinnedMesh(source);
  const b: SkinnedMesh = new SkinnedMesh(source);
  const first = must(createHeroPhysique('man', undefined, true), 'first hero');
  const second = must(createHeroPhysique('man', undefined, true), 'second hero');
  first.attach(a);
  second.attach(b);
  assert.equal(a.geometry, b.geometry);
  const shared: BufferGeometry = b.geometry;
  const width: number = shared.getAttribute('position').getZ(0);
  assert.ok(width > 0);
  assert.equal(shared.getAttribute('position').getZ(1), width);
  assert.equal(shared.getAttribute('position').getZ(2), 0);
  let released: number = 0;
  shared.addEventListener('dispose', (): void => { released += 1; });
  first.dispose();
  assert.equal(a.geometry, source);
  assert.equal(released, 0);
  assert.equal(b.geometry.getAttribute('position').getZ(0), width);
  assert.equal(source.getAttribute('position').getZ(0), 0);
  second.dispose();
  source.dispose();
  assert.equal(released, 1);
});

void test('the arm slider keeps its range and never changes a different wearer of the same sleeves', (): void => {
  const source: BufferGeometry = sleeves();
  const a: SkinnedMesh = new SkinnedMesh(source);
  const b: SkinnedMesh = new SkinnedMesh(source);
  const hero = must(createHeroPhysique('man', DEFAULT_PROPORTIONS, true), 'male hero');
  const other = must(createHeroPhysique('man', DEFAULT_PROPORTIONS, false), 'unmodified frame');
  hero.attach(a);
  other.attach(b);
  let last: number = -Infinity;
  for (const arms of [0, 25, 49, 50, 51, 75, 100]) {
    hero.set({ ...DEFAULT_PROPORTIONS, arms });
    const thickness: number = a.geometry.getAttribute('position').getZ(0);
    assert.ok(thickness > last);
    last = thickness;
    assert.equal(b.geometry.getAttribute('position').getZ(0), 0);
    if (arms === 0 || arms === 100) {
      other.set({ ...DEFAULT_PROPORTIONS, arms });
      assert.equal(thickness, b.geometry.getAttribute('position').getZ(0));
      other.set(DEFAULT_PROPORTIONS);
    }
  }
  hero.dispose();
  other.dispose();
});
