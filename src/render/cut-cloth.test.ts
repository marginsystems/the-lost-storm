import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshStandardMaterial, Texture } from 'three';
import { CUT_CLOTH, cutCloth } from './cut-cloth.ts';

void test('torn cloth with holes in its picture is cut out and hides what is behind it', (): void => {
  const cloth: MeshStandardMaterial = new MeshStandardMaterial({ map: new Texture(), transparent: true, depthWrite: false });
  cutCloth(cloth);
  assert.equal(cloth.transparent, false);
  assert.equal(cloth.depthWrite, true);
  assert.equal(cloth.alphaTest, CUT_CLOTH.cutoff);
});

void test('a solid body, a plain see-through one and a faded one are left alone', (): void => {
  const body: MeshStandardMaterial = new MeshStandardMaterial({ map: new Texture() });
  const glass: MeshStandardMaterial = new MeshStandardMaterial({ transparent: true, depthWrite: false });
  const faded: MeshStandardMaterial = new MeshStandardMaterial({ map: new Texture(), transparent: true, opacity: 0.4 });
  for (const material of [body, glass, faded]) {
    const { transparent, depthWrite }: MeshStandardMaterial = material;
    cutCloth(material);
    assert.deepEqual([material.transparent, material.depthWrite, material.alphaTest], [transparent, depthWrite, 0]);
  }
});
