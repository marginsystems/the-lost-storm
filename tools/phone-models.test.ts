import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JSONDocument } from '@gltf-transform/core';
import { Document } from '@gltf-transform/core';
import { modelFiles } from './model-size.ts';
import { makePhoneCopy, markOf, sourceMark } from './phone-models.ts';

const ORIGINAL: Uint8Array = new Uint8Array([1, 2, 3]);

void test('a copy carries the mark of the original it was made from', async (): Promise<void> => {
  const io = await modelFiles();
  const document: Document = new Document();
  document.createBuffer();
  const position = document.createAccessor().setType('VEC3').setArray(new Float32Array(9));
  document.createNode('Head').setMesh(document.createMesh('Head').addPrimitive(document.createPrimitive().setAttribute('POSITION', position)));
  makePhoneCopy(document, sourceMark(ORIGINAL), (image: Uint8Array): Uint8Array => image);
  const written: JSONDocument = await io.binaryToJSON(await io.writeBinary(document));
  assert.equal(markOf(written.json), sourceMark(ORIGINAL));
  assert.equal(written.json.extensionsRequired?.includes('EXT_meshopt_compression'), true);
});

void test('a changed original has another mark, and a file without one has none', (): void => {
  assert.notEqual(sourceMark(new Uint8Array([1, 2, 4])), sourceMark(ORIGINAL));
  assert.equal(markOf({ asset: { version: '2.0' } }), null);
});
