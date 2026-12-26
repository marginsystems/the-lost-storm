import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Accessor, Texture } from '@gltf-transform/core';
import { Document } from '@gltf-transform/core';
import { largePictureBytes, modelFiles, repackPictures, snapGeometry } from './model-size.ts';
import type { Size } from './shrink-size.ts';

const PNG = { bytes: 400, type: 'image/png', head: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], widthAt: 16, heightAt: 20 } as const;

function picture(width: number, height: number): Uint8Array {
  const bytes: Uint8Array = new Uint8Array(PNG.bytes);
  bytes.set(PNG.head);
  const view: DataView = new DataView(bytes.buffer);
  view.setUint32(PNG.widthAt, width);
  view.setUint32(PNG.heightAt, height);
  return bytes;
}

function addPicture(document: Document, name: string, width: number, height: number): Texture {
  return document.createTexture(name).setImage(picture(width, height)).setMimeType(PNG.type).setURI(`${name}.png`);
}

function valuesOf(accessor: Accessor): readonly number[] {
  const values: unknown = accessor.getArray();
  return values instanceof Float32Array || values instanceof Uint8Array ? [...values] : [];
}

void test('only pictures over the edge are made smaller, and they keep their shape', (): void => {
  const document: Document = new Document();
  const large: Texture = addPicture(document, 'skin', 2048, 1024);
  const small: Texture = addPicture(document, 'eyes', 256, 256);
  const asked: (Size | null)[] = [];
  const changed: number = repackPictures(document, 256, (_image: Uint8Array, size: Size | null): Uint8Array => {
    asked.push(size);
    return new Uint8Array([1, 2, 3]);
  });
  assert.equal(changed, 1);
  assert.deepEqual(asked, [[256, 128]]);
  assert.equal(large.getMimeType(), 'image/webp');
  assert.equal(large.getURI(), 'skin.webp');
  assert.equal(small.getMimeType(), PNG.type);
});

void test('with no edge every picture is encoded again at its own size, unless that saves little', (): void => {
  const document: Document = new Document();
  const lighter: Texture = addPicture(document, 'cloth', 2048, 2048);
  const alike: Texture = addPicture(document, 'hair', 1024, 1024);
  const made: Uint8Array[] = [new Uint8Array(PNG.bytes / 2), new Uint8Array(PNG.bytes - 1)];
  const changed: number = repackPictures(document, null, (image: Uint8Array): Uint8Array => made.shift() ?? image);
  assert.equal(changed, 1);
  assert.equal(lighter.getImage()?.byteLength, PNG.bytes / 2);
  assert.equal(alike.getImage()?.byteLength, PNG.bytes);
  assert.equal(alike.getMimeType(), PNG.type);
});

void test('points move to the nearest step, once each, and whole numbers stay as they are', (): void => {
  const document: Document = new Document();
  const position: Accessor = document.createAccessor().setType('VEC3').setArray(new Float32Array([0.26, -0.51, 1.99]));
  const joints: Accessor = document.createAccessor().setType('VEC4').setArray(new Uint8Array([7, 0, 0, 0]));
  const moved: Accessor = document.createAccessor().setType('VEC3').setArray(new Float32Array([0.13, 0, -0.12]));
  const target = document.createPrimitiveTarget('blink').setAttribute('POSITION', moved);
  const face = document.createPrimitive().setAttribute('POSITION', position).setAttribute('JOINTS_0', joints).addTarget(target);
  const shared = document.createPrimitive().setAttribute('POSITION', position);
  document.createMesh('Head').addPrimitive(face).addPrimitive(shared);
  snapGeometry(document, { POSITION: 4, JOINTS_0: 4 });
  assert.deepEqual(valuesOf(position), [0.25, -0.5, 2]);
  assert.deepEqual(valuesOf(moved), [0.25, 0, -0]);
  assert.deepEqual(valuesOf(joints), [7, 0, 0, 0]);
});

void test('the weight of a model counts only the pictures over the edge', async (): Promise<void> => {
  const io = await modelFiles();
  const document: Document = new Document();
  document.createBuffer();
  const skin: Texture = addPicture(document, 'skin', 1024, 1024);
  const eyes: Texture = addPicture(document, 'eyes', 128, 128);
  document.createMaterial('Head').setBaseColorTexture(skin).setNormalTexture(eyes);
  const model: Uint8Array = await io.writeBinary(document);
  assert.equal(await largePictureBytes(io, model, 256), PNG.bytes);
  assert.equal(await largePictureBytes(io, model, 1024), 0);
});
