import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { must } from '../../test/support.ts';
import { dressPiece, plainPanel } from './dress-piece.ts';
import { mergeSkinnedAlike } from './merge-alike.ts';
import { tintWearPieces } from './wear-tints.ts';
import type { Dresser } from './character-library.ts';

const dress: Dresser = (): never => {
  throw new Error('Panel masks must not replace shared materials');
};

void test('sleeves and trim stay plain when their vertices share a draw with the torso', (): void => {
  const source = new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial());
  source.bind(new Skeleton());
  const panels: string[] = ['Ranger_Body', 'Ranger_Arms', 'Ranger_Belt_1'];
  const pieces: SkinnedMesh[] = panels.map((name: string): SkinnedMesh => dressPiece(source, dress, {}, name));
  const merged: SkinnedMesh[] = mergeSkinnedAlike(pieces);
  assert.equal(merged.length, 1);
  const mask = must(merged[0], 'batch').geometry.getAttribute('plainPanel');
  const count: number = source.geometry.getAttribute('position').count;
  assert.equal(mask.count, count * panels.length);
  for (let i: number = 0; i < mask.count; i += 1) assert.equal(mask.getX(i), i < count ? 0 : 1);
  assert.ok(!source.geometry.hasAttribute('plainPanel'));
  assert.ok(plainPanel('Mage_Robe_Trim'));
  assert.ok(plainPanel('Mage_Uniform_Maid_Dress'));
  assert.ok(plainPanel('Mage_Shoe_Warden'));
  assert.ok(!plainPanel('Mage_Robe_Body'));
});

void test('marking and tinting a skirt retain its relative cloth shapes', (): void => {
  const geometry = new BoxGeometry();
  const shape = geometry.getAttribute('position').clone();
  geometry.morphAttributes.position = [shape];
  geometry.morphTargetsRelative = true;
  const skirt = new SkinnedMesh(geometry, new MeshStandardMaterial());
  const marked = dressPiece(skirt, dress, {}, 'Mage_Plate_Skirt');
  const tinted = must(tintWearPieces([marked], { Mage_Plate_Skirt: '#40546a' })[0], 'skirt');
  for (const piece of [marked, tinted]) {
    assert.equal(piece.geometry.morphAttributes.position?.[0], shape);
    assert.equal(piece.geometry.morphTargetsRelative, true);
    assert.notEqual(piece.geometry.morphAttributes, geometry.morphAttributes);
    assert.equal(piece.geometry.getAttribute('plainPanel').getX(0), 1);
  }
});

void test('metal assigned to a shared slot leaves the tailored shoe and cloth beneath the plates intact', (): void => {
  const leather = new MeshStandardMaterial();
  leather.name = 'MI_Ranger';
  leather.userData['fieldCloth'] = true;
  const boot = new SkinnedMesh(new BoxGeometry(), leather);
  boot.bind(new Skeleton());
  const surfaces = { MI_Ranger: 'helm_steel' };
  assert.equal(dressPiece(boot, dress, surfaces, 'Ranger_Feet').material, leather);
  const steel = new MeshStandardMaterial();
  const other = new SkinnedMesh(boot.geometry, steel);
  other.bind(new Skeleton());
  steel.name = leather.name;
  const metal = new MeshStandardMaterial();
  assert.equal(dressPiece(other, (): MeshStandardMaterial => metal, surfaces, 'Ranger_Feet').material, metal);
  boot.geometry.dispose();
  for (const material of [steel, metal, leather]) material.dispose();
});
