import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Color, MeshStandardMaterial, Skeleton, SkinnedMesh, Texture } from 'three';
import { must } from '../../test/support.ts';
import { mergeSkinnedAlike } from './merge-alike.ts';
import { tintWearPieces } from './wear-tints.ts';

void test('traveller piece tints share the original atlas and retain a single skinned batch', (): void => {
  const atlas: Texture = new Texture();
  const material: MeshStandardMaterial = new MeshStandardMaterial({ map: atlas });
  const geometry: BoxGeometry = new BoxGeometry();
  const body: SkinnedMesh = new SkinnedMesh(geometry, material);
  const belt: SkinnedMesh = new SkinnedMesh(geometry, material);
  const skeleton: Skeleton = new Skeleton();
  body.bind(skeleton);
  belt.bind(skeleton);
  belt.name = 'Ranger_Belt_1';

  const pieces: readonly SkinnedMesh[] = tintWearPieces([body, belt], { Ranger_Belt_1: '#94684c' });
  const coat: SkinnedMesh = must(pieces[0], 'tinted coat');
  const strap: SkinnedMesh = must(pieces[1], 'tinted belt');
  const colours = strap.geometry.getAttribute('color');
  const tint: Color = new Color('#94684c');
  assert.ok(Math.abs(colours.getX(0) - tint.r) < 0.00001);
  assert.equal(coat.geometry.getAttribute('color').getX(0), 1);
  assert.equal(strap.geometry.getAttribute('position'), geometry.getAttribute('position'));
  assert.equal(strap.geometry.index, geometry.index);
  assert.equal(geometry.hasAttribute('color'), false);
  assert.ok(coat.material instanceof MeshStandardMaterial);
  assert.equal(coat.material, strap.material);
  assert.equal(coat.material.map, atlas);
  assert.equal(coat.material.vertexColors, true);
  assert.equal(material.vertexColors, false);
  assert.equal(mergeSkinnedAlike(pieces).length, 1);
});

void test('skin primitives inside a tinted wearable stay untinted', (): void => {
  const cloth: MeshStandardMaterial = new MeshStandardMaterial({ name: 'cloth' });
  const skin: MeshStandardMaterial = new MeshStandardMaterial({ name: 'skin' });
  const geometry: BoxGeometry = new BoxGeometry();
  const body: SkinnedMesh = new SkinnedMesh(geometry, cloth);
  const bare: SkinnedMesh = new SkinnedMesh(geometry, skin);
  const skeleton: Skeleton = new Skeleton();
  body.bind(skeleton);
  bare.bind(skeleton);
  body.name = 'Mage_Mail_Legs';
  bare.name = 'Mage_Mail_Legs';

  const pieces: readonly SkinnedMesh[] = tintWearPieces([body, bare], { Mage_Mail_Legs: '#323442' });
  const dyed: SkinnedMesh = must(pieces[0], 'dyed piece');
  const exposed: SkinnedMesh = must(pieces[1], 'skin piece');
  assert.ok(dyed.material instanceof MeshStandardMaterial);
  assert.equal(dyed.material.vertexColors, true);
  assert.equal(exposed.material, skin);
  assert.equal(exposed.geometry.hasAttribute('color'), false);
});
