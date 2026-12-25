import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Texture } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { createMageAppearance } from './mage-appearance.ts';
import { tintWearPieces } from './wear-tints.ts';

void test('body texture maps use the skin light ceiling without the portrait shader', (): void => {
  const mage = createMageAppearance(new Group(), { ...DEFAULT_APPEARANCE, mageLook: 'frostveil' });
  const face = new MeshStandardMaterial({ name: 'skin', map: new Texture() });
  const midriff = face.clone();
  midriff.userData['wardrobeSkin'] = true;
  mage.dye(face);
  mage.dye(midriff);
  assert.ok(face.customProgramCacheKey().endsWith('-mage-skin'));
  assert.ok(midriff.customProgramCacheKey().endsWith('-mage-bare-skin'));
});

void test('a dark item tint leaves mounted metalwork and its stones intact', (): void => {
  const material = new MeshStandardMaterial({ name: 'dawn_wire' });
  material.userData['fixedTrim'] = true;
  const piece = new SkinnedMesh(new BoxGeometry(), material);
  piece.name = 'Mage_Crop_Leather';
  piece.bind(new Skeleton());
  assert.equal(tintWearPieces([piece], { Mage_Crop_Leather: '#30242b' })[0], piece);
  assert.equal(piece.geometry.hasAttribute('color'), false);
});
