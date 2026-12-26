import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, SkinnedMesh, Vector3 } from 'three';
import { DEFAULT_PROPORTIONS } from '../../sim/appearance.ts';
import { must } from '../../test/support.ts';
import { createHeroPhysique } from './hero-physique.ts';

function point(mesh: SkinnedMesh, index: number): Vector3 {
  return new Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), index);
}

void test('the Traveller gains a little depth below both cuffs and tapers into the original wrist', (): void => {
  const source: BufferGeometry = new BufferGeometry();
  source.setAttribute('position', new BufferAttribute(new Float32Array([
    0.38, 1.49, -0.03,
    0.54, 1.49, -0.03,
    -0.54, 1.49, -0.03,
    0.59, 1.49, -0.03,
    0.635, 1.49, -0.03,
    0.70, 1.49, -0.03,
    0.54, 1.12, -0.03,
  ]), 3));
  const body: SkinnedMesh = new SkinnedMesh(source);
  const other: SkinnedMesh = new SkinnedMesh(source);
  const hero = must(createHeroPhysique('man', DEFAULT_PROPORTIONS, true), 'Traveller');
  const matched = must(createHeroPhysique('man', { ...DEFAULT_PROPORTIONS, shoulders: 82, chest: 69, arms: 84 }, false), 'same build on another man');
  hero.attach(body);
  matched.attach(other);
  const full: Vector3 = point(body, 1);
  const added: Vector3 = full.clone().sub(point(other, 1));
  assert.ok(added.y > 0.002 && added.y < 0.005);
  assert.ok(added.z > 0.003 && added.z < 0.006);
  assert.equal(added.x, 0);
  assert.deepEqual(point(body, 2), new Vector3(-full.x, full.y, full.z));
  const taper: number = point(body, 3).z - point(other, 3).z;
  assert.ok(taper > 0 && taper < added.z);
  for (const index of [0, 4, 5, 6]) assert.deepEqual(point(body, index), point(other, index));
  let prior: number = -Infinity;
  for (const arms of [0, 25, 49, 50, 51, 75, 100]) {
    hero.set({ ...DEFAULT_PROPORTIONS, arms });
    const depth: number = point(body, 1).z;
    assert.ok(depth > prior);
    prior = depth;
  }
  hero.set(DEFAULT_PROPORTIONS);
  assert.deepEqual(point(body, 1), full);
  hero.dispose();
  matched.dispose();
  source.dispose();
});
