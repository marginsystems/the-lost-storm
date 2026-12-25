import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry, Object3D } from 'three';
import { Mesh } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { must } from '../../test/support.ts';
import { readAsWhole } from '../three-kit/real-numbers.ts';
import { createModelLoader } from './model-loader.ts';

const GLB = { magic: 0x46546c67, version: 2, json: 0x4e4f534a, binary: 0x004e4942, header: 12, chunk: 8, word: 4, space: 0x20 } as const;
const KIND = { ubyte: 5121, ushort: 5123 } as const;

function chunk(kind: number, bytes: Uint8Array, filler: number): Uint8Array {
  const length: number = Math.ceil(bytes.length / GLB.word) * GLB.word;
  const made: Uint8Array = new Uint8Array(GLB.chunk + length).fill(filler);
  const view: DataView = new DataView(made.buffer);
  view.setUint32(0, length, true);
  view.setUint32(GLB.word, kind, true);
  made.set(bytes, GLB.chunk);
  return made;
}

function packedModel(): ArrayBuffer {
  const positions: Uint8Array = new Uint8Array(new Uint16Array([0, 0, 0, 0, 65535, 0, 0, 0, 0, 7, 0, 0]).buffer);
  const joints: Uint8Array = new Uint8Array([2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  const weights: Uint8Array = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]);
  const json: string = JSON.stringify({
    asset: { version: '2.0' },
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
    accessors: [
      { bufferView: 0, componentType: KIND.ushort, count: 3, type: 'VEC3', min: [0, 0, 0], max: [65535, 7, 0] },
      { bufferView: 1, componentType: KIND.ubyte, count: 3, type: 'VEC4' },
      { bufferView: 2, componentType: KIND.ubyte, count: 3, type: 'VEC4', normalized: true },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.length, byteStride: 8 },
      { buffer: 0, byteOffset: positions.length, byteLength: joints.length },
      { buffer: 0, byteOffset: positions.length + joints.length, byteLength: weights.length },
    ],
    buffers: [{ byteLength: positions.length + joints.length + weights.length }],
  });
  const text: Uint8Array = chunk(GLB.json, new TextEncoder().encode(json), GLB.space);
  const data: Uint8Array = chunk(GLB.binary, Uint8Array.from([...positions, ...joints, ...weights]), 0);
  text.set(new TextEncoder().encode(json), GLB.chunk);
  const file: Uint8Array<ArrayBuffer> = new Uint8Array(GLB.header + text.length + data.length);
  const view: DataView = new DataView(file.buffer);
  view.setUint32(0, GLB.magic, true);
  view.setUint32(GLB.word, GLB.version, true);
  view.setUint32(GLB.word * 2, file.length, true);
  file.set(text, GLB.header);
  file.set(data, GLB.header + text.length);
  return file.buffer;
}

function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh;
}

function geometryOf(root: Object3D): BufferGeometry {
  const found: BufferGeometry[] = [];
  root.traverse((object: Object3D): void => {
    if (isMesh(object)) found.push(object.geometry);
  });
  return must(found[0], 'geometry');
}

void test('a model with packed positions and joints reaches the game in floats, so no shader is built for its packing', async (): Promise<void> => {
  const model: GLTF = await createModelLoader().parseAsync(packedModel(), '');
  const geometry: BufferGeometry = geometryOf(model.scene);
  for (const name of ['position', 'skinIndex', 'skinWeight']) assert.ok(!readAsWhole(geometry.getAttribute(name)), name);
  const position = geometry.getAttribute('position');
  assert.deepEqual([position.getX(1), position.getY(2), position.getZ(2)], [65535, 7, 0]);
  const joints = geometry.getAttribute('skinIndex');
  assert.deepEqual([joints.getX(0), joints.getX(1), joints.getX(2)], [2, 1, 0]);
  assert.equal(geometry.getAttribute('skinWeight').getX(0), 1);
});
