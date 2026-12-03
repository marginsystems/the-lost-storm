import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, Primitive } from '@gltf-transform/core';
import type { Accessor } from '@gltf-transform/core';
import { simplifyDocument } from './simplify-model.ts';

void test('simplifying a triangle primitive leaves the indices shared with an outline intact', async (): Promise<void> => {
  const document = new Document();
  const buffer = document.createBuffer();
  const original = new Uint16Array([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  const shared: Accessor = document.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(original.slice());
  const positions: Accessor = document.createAccessor().setBuffer(buffer).setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0.5, 0]));
  const sheet: Primitive = document.createPrimitive().setAttribute('POSITION', positions).setIndices(shared);
  const lines = Primitive.Mode.LINES;
  assert.ok(lines !== undefined);
  const outline: Primitive = sheet.clone().setMode(lines);
  document.createMesh('sheet').addPrimitive(sheet);
  document.createMesh('outline').addPrimitive(outline);

  await simplifyDocument(document, { ratio: 0.5, error: 1, minTriangles: 1 });

  assert.equal(sheet.getIndices()?.getCount(), 6);
  assert.equal(outline.getIndices(), shared);
  assert.deepEqual(outline.getIndices()?.getArray(), original);
});
