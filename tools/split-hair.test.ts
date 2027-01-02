import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, Node, Texture } from '@gltf-transform/core';
import { Document } from '@gltf-transform/core';
import { keepHair, SPLIT_HAIR } from './split-hair.ts';

const STYLES: Readonly<Record<string, string>> = { Short: 'MI_Hair_1', Beard: 'MI_Hair_1', Long: SPLIT_HAIR.longMaterial, Knot: SPLIT_HAIR.longMaterial };

function wardrobe(): Document {
  const document: Document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene();
  const joint: Node = document.createNode('Head');
  scene.addChild(joint);
  const skin = document.createSkin().addJoint(joint);
  const materials: ReadonlyMap<string, Material> = new Map<string, Material>(
    [...new Set<string>(Object.values(STYLES))].map((name: string): [string, Material] => [name, document.createMaterial(name).setBaseColorTexture(document.createTexture(`${name} picture`).setImage(new Uint8Array([1, 2, 3])).setMimeType('image/webp'))]),
  );
  for (const [style, material] of Object.entries(STYLES)) {
    const points = document.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buffer);
    const part = document.createPrimitive().setAttribute('POSITION', points).setMaterial(materials.get(material) ?? null);
    scene.addChild(document.createNode(style).setMesh(document.createMesh(style).addPrimitive(part)).setSkin(skin));
  }
  return document;
}

function pictures(document: Document): readonly string[] {
  return document.getRoot().listTextures().map((texture: Texture): string => texture.getName());
}

void test('each file keeps its own styles and only the pictures they use', async (): Promise<void> => {
  const [short, long]: readonly [Document, Document] = [wardrobe(), wardrobe()];
  assert.deepEqual(await keepHair(short, false), ['Short', 'Beard']);
  assert.deepEqual(await keepHair(long, true), ['Long', 'Knot']);
  assert.deepEqual([pictures(short), pictures(long)], [['MI_Hair_1 picture'], [`${SPLIT_HAIR.longMaterial} picture`]]);
});

void test('the head joint the styles hang on stays in both files', async (): Promise<void> => {
  const halves: readonly Document[] = [wardrobe(), wardrobe()];
  await Promise.all(halves.map((document: Document, index: number): Promise<readonly string[]> => keepHair(document, index === 1)));
  for (const document of halves) {
    assert.ok(document.getRoot().listNodes().some((node: Node): boolean => node.getName() === 'Head'));
    assert.equal(document.getRoot().listSkins().length, 1);
  }
});

void test('a file that was split before has no long style left to move', async (): Promise<void> => {
  const document: Document = wardrobe();
  await keepHair(document, false);
  assert.deepEqual(await keepHair(document, true), []);
});
