import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { createMageAppearance, FACE_LIGHT, MAGE_HAIR_SHEEN, MAGE_ROOT_BLEND, MAGE_ROOT_VERTEX } from './mage-appearance.ts';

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
  mage.setHairCover('helmet');
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'frostveil' });
  assert.equal(hair.visible, true);
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 1]);
  mage.setHairCover('none');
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
  mage.setHairCover('helmet');
  assert.equal(hair.visible, true);
  assert.equal(crown.visible, false);
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 1]);
  assert.deepEqual(crown.morphTargetInfluences, [1, 0]);
  mage.setHairCover('none');
  assert.equal(hair.visible, true);
  assert.equal(crown.visible, true);
  assert.deepEqual(crown.morphTargetInfluences, [1, 0]);
});

void test('an open hood shows the hair made for it, and a closed helmet or a bare head never does', (): void => {
  const { root, hair, crown } = hairModel(true, true);
  const under: Mesh = new Mesh(new BufferGeometry(), hair.material);
  under.name = 'hair_hood';
  under.visible = false;
  root.add(under);
  const mage = createMageAppearance(root, { ...DEFAULT_APPEARANCE, mageLook: 'briarwatch' });
  const shown = (): readonly unknown[] => [under.visible, crown?.visible, hair.visible, hair.morphTargetInfluences?.[2]];
  assert.deepEqual(shown(), [false, true, true, 0]);
  mage.setHairCover('hood');
  assert.deepEqual(shown(), [true, false, true, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'frostveil' });
  assert.deepEqual(shown(), [true, false, true, 1]);
  mage.setHairCover('helmet');
  assert.deepEqual(shown(), [false, false, true, 1]);
  mage.setHairCover('none');
  assert.deepEqual(shown(), [false, true, true, 0]);
});

void test('covering Mage hair falls back to hiding hair when MageHairHelm morph is absent', (): void => {
  const { root, hair } = hairModel(false);
  const mage = createMageAppearance(root, DEFAULT_APPEARANCE);
  mage.setHairCover('helmet');
  assert.equal(hair.visible, false);
  mage.setHairCover('none');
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
  mage.setHairCover('helmet');
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 3 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 1 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 0, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 3 });
  mage.setHairCover('none');
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 0]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 1 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 0, 0]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch' });
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 0]);
});

void test('the light on her face stays inside safe shader limits', (): void => {
  assert.deepEqual(unsafeGlsl(FACE_LIGHT), []);
});
