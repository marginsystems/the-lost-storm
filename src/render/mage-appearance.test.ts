import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { createMageAppearance } from './mage-appearance.ts';

function hairModel(withHelmMorph: boolean): { readonly root: Group; readonly hair: Mesh } {
  const root: Group = new Group();
  const hair: Mesh = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ name: 'hair' }));
  hair.name = 'hair';
  hair.morphTargetDictionary = withHelmMorph
    ? { MageHairSwept: 0, MageHairCollar: 1, MageHairHelm: 2 }
    : { MageHairSwept: 0, MageHairCollar: 1 };
  hair.morphTargetInfluences = withHelmMorph ? [0, 0, 0] : [0, 0];
  root.add(hair);
  return { root, hair };
}

void test('covering Mage hair tucks the crown with MageHairHelm instead of hiding the hair mesh', (): void => {
  const { root, hair } = hairModel(true);
  const mage = createMageAppearance(root, { ...DEFAULT_APPEARANCE, mageLook: 'briarwatch' });
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 0]);
  mage.setHairCovered(true);
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [0, 0, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'frostveil' });
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [0, 0, 1]);
  mage.setHairCovered(false);
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 0]);
});

void test('covering Mage hair falls back to hiding hair when MageHairHelm morph is absent', (): void => {
  const { root, hair } = hairModel(false);
  const mage = createMageAppearance(root, DEFAULT_APPEARANCE);
  mage.setHairCovered(true);
  assert.equal(hair.visible, false);
  mage.setHairCovered(false);
  assert.equal(hair.visible, true);
});
