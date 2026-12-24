import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { createCoveredHair } from './hair-cover.ts';
import { createMageAppearance, FACE_LIGHT, MAGE_HAIR_SHEEN, MAGE_ROOT_BLEND, MAGE_ROOT_VERTEX } from './mage-appearance.ts';

function strands(name: string, morphs: readonly string[]): Mesh {
  const mesh: Mesh = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ name: 'hair' }));
  mesh.name = name;
  mesh.morphTargetDictionary = Object.fromEntries(morphs.map((morph: string, index: number): [string, number] => [morph, index]));
  mesh.morphTargetInfluences = morphs.map((): number => 0);
  return mesh;
}

void test('Mage fringe and crown blends use ordered smoothstep edges', (): void => {
  assert.deepEqual(unsafeGlsl(MAGE_ROOT_VERTEX), []);
  assert.deepEqual(unsafeGlsl(MAGE_ROOT_BLEND), []);
});

void test('Mage hair sheen GLSL never calls pow on an unclamped negative term', (): void => {
  assert.deepEqual(unsafeGlsl(MAGE_HAIR_SHEEN), []);
});

void test('mage style overrides follow both sections through Look and helmet changes', (): void => {
  const hair: Mesh = strands('hair', ['MageHairSwept', 'MageHairCollar', 'MageHairHelm']);
  const crown: Mesh = strands('hair_crown', ['MageHairSwept', 'MageHairCollar']);
  const root: Group = new Group().add(hair, crown);
  const mage = createMageAppearance(root);
  const covered = createCoveredHair(root);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'frostveil', hairStyle: 2 });
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 0]);
  assert.deepEqual(crown.morphTargetInfluences, [1, 0]);
  covered.wear([{ covers: ['hair'] }]);
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 3 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 1 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 0, 1]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 3 });
  covered.wear([]);
  assert.deepEqual(hair.morphTargetInfluences, [0, 1, 0]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch', hairStyle: 1 });
  assert.deepEqual(hair.morphTargetInfluences, [0, 0, 0]);
  mage.set({ ...DEFAULT_APPEARANCE, mageLook: 'briarwatch' });
  assert.deepEqual(hair.morphTargetInfluences, [1, 0, 0]);
});

void test('the light on her face stays inside safe shader limits', (): void => {
  assert.deepEqual(unsafeGlsl(FACE_LIGHT), []);
});
