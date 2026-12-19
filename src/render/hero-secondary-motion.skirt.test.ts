import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, MeshStandardMaterial, SkinnedMesh } from 'three';
import { must } from '../../test/support.ts';
import { createHeroSecondaryMotion } from './hero-secondary-motion.ts';

void test('the mage hem follows a turn while the waistband and legs stay fixed', (): void => {
  const motion = must(createHeroSecondaryMotion('mage', undefined), 'mage motion');
  const source = new BufferGeometry();
  source.setAttribute('position', new BufferAttribute(new Float32Array([0, 0.76, 0, 0, 0.94, 0, 0, 0.76, 0]), 3));
  const skirt = new SkinnedMesh(source, new MeshStandardMaterial());
  const legs = new SkinnedMesh(source, new MeshStandardMaterial());
  motion.attach(skirt, 'chest');
  motion.attach(legs, 'legs');
  motion.step(1 / 60, 0, 0.1);
  assert.equal(legs.geometry, source);
  const side = must(skirt.geometry.morphAttributes.position?.[0], 'hem');
  assert.ok(side.getX(0) > 0);
  assert.equal(side.getX(1), 0);
  assert.ok((skirt.morphTargetInfluences?.[0] ?? 0) > 0);
  motion.step(1 / 60, 0, 0, true);
  assert.equal(skirt.morphTargetInfluences?.[0], 0);
  motion.dispose();
  assert.equal(skirt.geometry, source);
});

void test('pelvis roll lifts opposite sides of the mage hem in opposite directions', (): void => {
  const pelvis = new Bone();
  const motion = must(createHeroSecondaryMotion('mage', pelvis), 'mage motion');
  const source = new BufferGeometry();
  source.setAttribute('position', new BufferAttribute(new Float32Array([-0.16, 0.76, 0, 0.16, 0.76, 0, 0, 0.94, 0]), 3));
  const skirt = new SkinnedMesh(source, new MeshStandardMaterial());
  motion.attach(skirt, 'chest');
  motion.step(1 / 60, 0, 0);
  pelvis.rotation.z = 0.08;
  motion.step(1 / 60, 0, 0);
  const side = must(skirt.geometry.morphAttributes.position?.[0], 'side');
  assert.ok(side.getY(0) < 0 && side.getY(1) > 0);
  assert.equal(side.getY(2), 0);
  assert.ok((skirt.morphTargetInfluences?.[0] ?? 0) > 0);
  motion.dispose();
});
