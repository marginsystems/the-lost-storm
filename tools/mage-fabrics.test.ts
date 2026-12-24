import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type Material } from '@gltf-transform/core';
import { must } from '../test/support.ts';
import { fabricsOf, skinOf, WEAVE } from './mage-fabrics.ts';

function wardrobe(): Document {
  const document: Document = new Document();
  document.createBuffer();
  for (const weave of [WEAVE, 'leather']) document.createMaterial(weave).setNormalTexture(document.createTexture(`${weave}_weave`).setImage(new Uint8Array([1, 2, 3])).setMimeType('image/png'));
  document.createMaterial('skin').setBaseColorFactor([0.8, 0.6, 0.5, 1]).setRoughnessFactor(0.55).setMetallicFactor(0);
  return document;
}

void test('a woven fabric gets the weave it names, a smooth one none, and one weave is copied once', (): void => {
  const document: Document = new Document();
  const looks: Map<string, Material> = fabricsOf(document, wardrobe(), {
    satin: { roughness: 0.4, metallic: 0, woven: 0.15 },
    hem: { roughness: 0.8, metallic: 0, woven: 0.5 },
    boot: { roughness: 0.46, metallic: 0, woven: 0.35, weave: 'leather' },
    steel: { roughness: 0.52, metallic: 0.62, woven: 0 },
  });
  const weaveOf = (name: string): string | undefined => must(looks.get(name), name).getNormalTexture()?.getName();
  assert.deepEqual(['satin', 'hem', 'boot', 'steel'].map(weaveOf), [`${WEAVE}_weave`, `${WEAVE}_weave`, 'leather_weave', undefined]);
  assert.equal(document.getRoot().listTextures().length, 2);
  const boot: Material = must(looks.get('boot'), 'boot');
  assert.deepEqual([boot.getName(), boot.getRoughnessFactor(), boot.getMetallicFactor(), boot.getNormalScale(), boot.getDoubleSided()], ['boot', 0.46, 0, 0.35, true]);
});

void test('a weave the wardrobe does not have is reported', (): void => {
  assert.throws((): unknown => fabricsOf(new Document(), wardrobe(), { lace: { roughness: 1, metallic: 0, woven: 1, weave: 'lace' } }), /lace/);
});

void test('her skin keeps its own tone and shine in every file it is copied to', (): void => {
  const skin: Material = skinOf(new Document(), wardrobe(), 'skin');
  assert.deepEqual([skin.getName(), skin.getBaseColorFactor(), skin.getRoughnessFactor(), skin.getMetallicFactor()], ['skin', [0.8, 0.6, 0.5, 1], 0.55, 0]);
});
