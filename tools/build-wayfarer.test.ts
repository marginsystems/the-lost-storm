import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NodeIO, type Document, type Material, type Mesh, type Primitive, type Texture } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { must } from '../test/support.ts';

const SHAPES: Readonly<Record<string, readonly string[]>> = {
  Head: ['close_eyes', 'serious', 'eyes_happy', 'mouth_smile_01'],
  Eyebrows: ['close_eyes', 'serious', 'eyes_happy'],
  Eyes: ['eyes_look_left', 'eyes_look_right', 'eyes_look_up', 'eyes_look_down'],
};

void test('the shipped male face keeps the expressive poses and all three material maps through compression', async (): Promise<void> => {
  await MeshoptDecoder.ready;
  const io: NodeIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document: Document = await io.read('public/models/characters/man.glb');
  const pieces: Mesh[] = document.getRoot().listMeshes();
  for (const [name, shapes] of Object.entries(SHAPES)) {
    const mesh: Mesh = must(pieces.find((m: Mesh): boolean => m.getName() === name), name);
    const part: Primitive = must(mesh.listPrimitives()[0], name);
    assert.deepEqual(mesh.getExtras()['targetNames'], shapes);
    assert.equal(part.listTargets().length, shapes.length);
    const count: number = must(part.getAttribute('POSITION'), 'face positions').getCount();
    for (const target of part.listTargets()) {
      assert.equal(target.getAttribute('POSITION')?.getCount(), count);
      assert.equal(target.getAttribute('NORMAL')?.getCount(), count);
    }
    const material: Material = must(part.getMaterial(), name);
    assert.equal(material.getExtras()['heroSurface'], true);
    const maps: readonly (Texture | null)[] = [material.getBaseColorTexture(), material.getNormalTexture(), material.getMetallicRoughnessTexture()];
    for (const map of maps) {
      const size = must(map?.getSize(), name);
      assert.ok(Math.min(...size) >= (name === 'Head' ? 2048 : 1024));
    }
  }
});
