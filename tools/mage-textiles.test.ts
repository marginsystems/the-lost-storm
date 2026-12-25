import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type Material } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { must } from '../test/support.ts';
import { dressMaterials, textilePixels } from './mage-textiles.ts';

void test('tangent normals stay unit length across tile edges with glTF positive Y toward the top row', (): void => {
  const size: number = 197;
  for (const pattern of ['loom', 'grain', 'links'] as const) {
    const { heights, normal } = textilePixels(pattern, size);
    const at = (x: number, y: number): number => must(heights[((y + size) % size) * size + ((x + size) % size)], 'height');
    for (let i: number = 0; i < heights.length; i += 7) {
      const x: number = i % size;
      const y: number = Math.floor(i / size);
      const component = (offset: number): number => must(normal[i * 3 + offset], 'normal') / 127.5 - 1;
      assert.ok(component(2) > 0);
      assert.ok(Math.abs(Math.hypot(component(0), component(1), component(2)) - 1) < 0.008);
      assert.ok(component(0) * (at(x - 1, y) - at(x + 1, y)) >= -0.001);
      assert.ok(component(1) * (at(x, y + 1) - at(x, y - 1)) >= -0.001);
    }
  }
});

async function finish(material: Material): Promise<number> {
  const bytes: Uint8Array = must(material.getMetallicRoughnessTexture()?.getImage(), 'finish');
  const stats = await sharp(bytes).stats();
  const channel = must(stats.channels[1], 'roughness');
  assert.ok(channel.max - channel.min > 10);
  return channel.mean;
}

void test('matching cloth shares colour and weave, but has a different finish on satin', async (): Promise<void> => {
  EXTTextureWebP.register();
  const document: Document = new Document();
  const body: Material = document.createMaterial('dress');
  const ribbon: Material = document.createMaterial('ribbon');
  const position = document.createAccessor().setBuffer(document.createBuffer()).setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
  const part = document.createPrimitive().setAttribute('POSITION', position).setMaterial(ribbon);
  document.createNode().setMesh(document.createMesh().addPrimitive(part));
  await dressMaterials(document, new Map([['dress', body], ['ribbon', ribbon]]), { dress: 'twill', ribbon: 'satin' });
  assert.equal(body.getBaseColorTexture(), ribbon.getBaseColorTexture());
  assert.equal(body.getNormalTexture(), ribbon.getNormalTexture());
  assert.ok(body.getNormalScale() > ribbon.getNormalScale());
  assert.notEqual(body.getMetallicRoughnessTexture(), ribbon.getMetallicRoughnessTexture());
  assert.equal(body.getExtras()['heroSurface'], true);
  assert.equal(part.getAttribute('TEXCOORD_0')?.getCount(), position.getCount());
  for (const texture of document.getRoot().listTextures()) assert.deepEqual(texture.getSize(), [1024, 1024]);
  assert.ok(await finish(body) > await finish(ribbon));
});
