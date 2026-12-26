import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document } from '@gltf-transform/core';
import { shapeBrows } from './wayfarer-brows.ts';

void test('lash trimming discards complete faces even when three rejected corners span different triangles', (): void => {
  const doc: Document = new Document();
  const position = doc.createAccessor().setType('VEC3').setArray(new Float32Array([
    0, 0, 0.08, 0.01, 0, 0.08, 0, 0.01, 0.08, 0.02, 0.02, 0.08, 0.03, 0.03, 0.01,
  ]));
  const uv = doc.createAccessor().setType('VEC2').setArray(new Float32Array([0, 0.9, 1, 0.9, 0, 1, 0, 0.7, 0, 0.9]));
  const indices = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 3, 4, 2, 1, 2, 3, 0, 0, 1, 2]));
  const part = doc.createPrimitive().setAttribute('POSITION', position).setAttribute('TEXCOORD_0', uv).setIndices(indices);
  shapeBrows(part);
  assert.deepEqual([indices.getScalar(0), indices.getScalar(1), indices.getScalar(2)], [0, 1, 2]);
  for (let i = 3; i < indices.getCount(); i += 1) assert.ok(indices.getScalar(i) >= 3);
});
