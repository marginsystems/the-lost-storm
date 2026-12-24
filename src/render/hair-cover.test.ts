import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh } from 'three';
import { createCoveredHair, hairCoverOf } from './hair-cover.ts';

const HOOD = { covers: ['hair'], showsFringe: true } as const;
const HELMET = { covers: ['hair'] } as const;
const COAT = { covers: [] } as const;

function strands(name: string, morphs: readonly string[]): Mesh {
  const mesh: Mesh = new Mesh(new BufferGeometry());
  mesh.name = name;
  mesh.morphTargetDictionary = Object.fromEntries(morphs.map((morph: string, index: number): [string, number] => [morph, index]));
  mesh.morphTargetInfluences = morphs.map((): number => 0);
  return mesh;
}

void test('what she wears decides how much of her hair is left in view', (): void => {
  assert.equal(hairCoverOf([]), 'none');
  assert.equal(hairCoverOf([COAT]), 'none');
  assert.equal(hairCoverOf([COAT, HOOD]), 'hood');
  assert.equal(hairCoverOf([COAT, HELMET]), 'helmet');
});

void test('a closed helmet wins over an open hood', (): void => {
  assert.equal(hairCoverOf([HOOD, HELMET]), 'helmet');
  assert.equal(hairCoverOf([HELMET, HOOD]), 'helmet');
});

void test('headgear hides the crown and tucks the long hair, and an open hood shows the hair made for it', (): void => {
  const [hair, crown, under] = [strands('hair', ['MageHairSwept', 'MageHairHelm']), strands('hair_crown', ['MageHairSwept']), strands('hair_hood', [])];
  under.visible = false;
  const covered = createCoveredHair(new Group().add(hair, crown, under));
  const shown = (): readonly unknown[] => [covered.cover(), hair.visible, crown.visible, under.visible, hair.morphTargetInfluences, crown.morphTargetInfluences];
  assert.deepEqual(shown(), ['none', true, true, false, [0, 0], [0]]);
  covered.wear([COAT, HOOD]);
  assert.deepEqual(shown(), ['hood', true, false, true, [0, 1], [0]]);
  covered.wear([HELMET]);
  assert.deepEqual(shown(), ['helmet', true, false, false, [0, 1], [0]]);
  covered.wear([COAT]);
  assert.deepEqual(shown(), ['none', true, true, false, [0, 0], [0]]);
});

void test('hair that cannot be tucked is hidden whole under headgear', (): void => {
  const hair: Mesh = strands('hair', ['MageHairSwept']);
  const covered = createCoveredHair(new Group().add(hair));
  covered.wear([HELMET]);
  assert.equal(hair.visible, false);
  covered.wear([]);
  assert.equal(hair.visible, true);
});

void test('a figure without this hair stays uncovered whatever it wears', (): void => {
  const covered = createCoveredHair(null);
  covered.wear([HELMET]);
  assert.equal(covered.cover(), 'none');
});
