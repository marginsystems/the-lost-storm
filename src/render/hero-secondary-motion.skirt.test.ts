import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, MeshStandardMaterial, SkinnedMesh } from 'three';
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
