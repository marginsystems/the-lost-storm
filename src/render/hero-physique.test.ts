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

void test('the Traveller has athletic thighs and tapered calves with clearance at the knees and inseam', (): void => {
  const source: BufferGeometry = new BufferGeometry();
  source.setAttribute('position', new BufferAttribute(new Float32Array([
    0.17, 0.74, 0.04, -0.17, 0.74, 0.04,
    0.15, 0.335, -0.12, -0.15, 0.335, -0.12,
    0.15, 0.542, 0.03, 0.14, 0.18, 0.01,
    0.17, 0.95, 0.08, 0.009, 0.74, -0.04,
  ]), 3));
  const body: SkinnedMesh = new SkinnedMesh(source);
  const hero = must(createHeroPhysique('man', DEFAULT_PROPORTIONS, true), 'Traveller');
  hero.attach(body);
  const rest = source.getAttribute('position');
  const shaped = body.geometry.getAttribute('position');
  const thigh: number = shaped.getX(0) - rest.getX(0);
  const calf: number = shaped.getX(2) - rest.getX(2);
  assert.ok(thigh > 0.005 && thigh < 0.008);
  assert.ok(calf < -0.002 && calf > -0.004);
  assert.ok(shaped.getZ(0) > rest.getZ(0));
  assert.ok(shaped.getZ(2) > rest.getZ(2));
  for (const i of [0, 2]) {
    assert.equal(shaped.getX(i), -shaped.getX(i + 1));
    assert.equal(shaped.getZ(i), shaped.getZ(i + 1));
  }
  for (let i: number = 0; i < rest.count; i += 1) {
    assert.equal(shaped.getY(i), rest.getY(i));
    if (i < 4) continue;
    assert.equal(shaped.getX(i), rest.getX(i));
    assert.equal(shaped.getZ(i), rest.getZ(i));
  }
  const other: SkinnedMesh = new SkinnedMesh(source);
  const man = must(createHeroPhysique('man', DEFAULT_PROPORTIONS, false), 'other man');
  man.attach(other);
  const plain = other.geometry.getAttribute('position');
  assert.deepEqual(plain.array, rest.array);
  let lastThigh: number = -Infinity;
  let lastCalf: number = -Infinity;
  for (const legs of [0, 25, 49, 50, 51, 75, 100]) {
    hero.set({ ...DEFAULT_PROPORTIONS, legs });
    man.set({ ...DEFAULT_PROPORTIONS, legs });
    assert.ok(shaped.getX(0) > lastThigh && shaped.getX(2) > lastCalf);
    if (legs === 0 || legs === 100) {
      for (const i of [0, 1, 4, 5, 6, 7]) {
        assert.equal(shaped.getX(i), plain.getX(i));
        assert.equal(shaped.getZ(i), plain.getZ(i));
      }
    }
    lastThigh = shaped.getX(0);
    lastCalf = shaped.getX(2);
  }
  hero.dispose();
  man.dispose();
  source.dispose();
});
