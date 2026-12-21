import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { createMageAppearance, MAGE_HAIR_SHEEN, MAGE_ROOT_BLEND, MAGE_ROOT_VERTEX } from './mage-appearance.ts';

function hairModel(withHelmMorph: boolean, withCrown: boolean = false): { readonly root: Group; readonly hair: Mesh; readonly crown: Mesh | null } {
  const root: Group = new Group();
  const hair: Mesh = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ name: 'hair' }));
  hair.name = 'hair';
  hair.morphTargetDictionary = withHelmMorph
    ? { MageHairSwept: 0, MageHairCollar: 1, MageHairHelm: 2 }
    : { MageHairSwept: 0, MageHairCollar: 1 };
  hair.morphTargetInfluences = withHelmMorph ? [0, 0, 0] : [0, 0];
  root.add(hair);
  let crown: Mesh | null = null;
  if (withCrown) {
    crown = new Mesh(new BufferGeometry(), hair.material);
    crown.name = 'hair_crown';
    crown.morphTargetDictionary = { MageHairSwept: 0, MageHairCollar: 1 };
    crown.morphTargetInfluences = [0, 0];
    root.add(crown);
  }
  return { root, hair, crown };
}

void test('covering Mage hair tucks the crown with MageHairHelm instead of hiding the hair mesh', (): void => {
  const { root, hair } = hairModel(true);
  const mage = createMageAppearance(root, { ...DEFAULT_APPEARANCE, mageLook: 'briarwatch' });
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 0]);
  mage.setHairCovered(true);
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'frostveil' });
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 1]);
  mage.setHairCovered(false);
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 0]);
});

void test('covering split Mage hair hides hair_crown cleanly while keeping flowing back hair visible with MageHairHelm', (): void => {
  const { root, hair, crown } = hairModel(true, true);
  assert.ok(crown !== null);
  const mage = createMageAppearance(root, { ...DEFAULT_APPEARANCE, mageLook: 'briarwatch' });
  assert.equal(hair.visible, true);
  assert.equal(crown.visible, true);
  assert.deepEqual(crown.morphTargetInfluences, [1, 0]);
  mage.setHairCovered(true);
  assert.equal(hair.visible, true);
  assert.equal(crown.visible, false);
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 1]);
  assert.deepEqual(crown.morphTargetInfluences, [1, 0]);
  mage.setHairCovered(false);
  assert.equal(hair.visible, true);
  assert.equal(crown.visible, true);
  assert.deepEqual(crown.morphTargetInfluences, [1, 0]);
});

void test('covering Mage hair falls back to hiding hair when MageHairHelm morph is absent', (): void => {
  const { root, hair } = hairModel(false);
  const mage = createMageAppearance(root, DEFAULT_APPEARANCE);
  mage.setHairCovered(true);
  assert.equal(hair.visible, false);
  mage.setHairCovered(false);
  assert.equal(hair.visible, true);
});

void test('Mage fringe and crown blends use ordered smoothstep edges', (): void => {
  assert.deepEqual(unsafeGlsl(MAGE_ROOT_VERTEX), []);
  assert.deepEqual(unsafeGlsl(MAGE_ROOT_BLEND), []);
});

void test('Mage hair sheen GLSL never calls pow on an unclamped negative term', (): void => {
  assert.deepEqual(unsafeGlsl(MAGE_HAIR_SHEEN), []);
});

void test('mage style overrides follow both sections through Look and helmet changes', (): void => {
  const { root, hair, crown } = hairModel(true, true);
  const mage = createMageAppearance(root);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'frostveil', hairStyle: 2 });
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 0]);
  assert.deepEqual(crown?.morphTargetInfluences, [1, 0]);
  mage.setHairCovered(true);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 3 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 1 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 0, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 3 });
  mage.setHairCovered(false);
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 0]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 1 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 0, 0]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch' });
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 0]);
});

void test('mage eyelids close briefly, reopen, and leave other expressions untouched', (): void => {
  const face = new Mesh();
  face.morphTargetDictionary = { close_eyes: 0, mouth_smile_01: 1 };
  face.morphTargetInfluences = [0, 0.4];
  const mage = createMageAppearance(face);
  let closed: number = 0;
  let before: number = 0;
  for (let frame: number = 0; frame < 900; frame += 1) {
    mage.blink(1 / 60, false);
    const amount: number = face.morphTargetInfluences[0] ?? -1;
    assert.ok(amount >= 0 && amount <= 1);
    assert.ok(Math.abs(amount - before) < 0.36);
    if (amount === 1 && before < 1) closed += 1;
    before = amount;
    assert.equal(face.morphTargetInfluences[1], 0.4);
  }
  assert.equal(closed, 3);
  mage.blink(0, true);
  assert.equal(face.morphTargetInfluences[0], 0);
});
