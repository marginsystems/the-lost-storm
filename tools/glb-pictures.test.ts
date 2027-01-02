import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LosslessPicture } from './glb-pictures.ts';
import { losslessPictures } from './glb-pictures.ts';

interface Picture {
  readonly name?: string;
  readonly mimeType: string;
  readonly chunk: string;
}

const PICTURE_BYTES: number = 24;

function pictureOf(chunk: string): Buffer {
  const bytes: Buffer = Buffer.alloc(PICTURE_BYTES);
  bytes.write('RIFF', 0, 'latin1');
  bytes.write('WEBP', 8, 'latin1');
  bytes.write(chunk, 12, 'latin1');
  return bytes;
}

function glb(pictures: readonly Picture[]): Uint8Array {
  const json: Buffer = Buffer.from(
    JSON.stringify({
      images: pictures.map(({ name, mimeType }: Picture, index: number): object => ({ ...(name === undefined ? {} : { name }), mimeType, bufferView: index })),
      bufferViews: pictures.map((_: Picture, index: number): object => ({ ...(index === 0 ? {} : { byteOffset: index * PICTURE_BYTES }), byteLength: PICTURE_BYTES })),
    }),
  );
  const head: Buffer = Buffer.alloc(20);
  head.writeUInt32LE(json.length, 12);
  return new Uint8Array(Buffer.concat([head, json, Buffer.alloc(8), ...pictures.map(({ chunk }: Picture): Buffer => pictureOf(chunk))]));
}

void test('a model names each of its pictures that is stored without loss, with its size', (): void => {
  const pictures: readonly Picture[] = [
    { name: 'coat', mimeType: 'image/webp', chunk: 'VP8 ' },
    { name: 'coat normal', mimeType: 'image/webp', chunk: 'VP8L' },
    { name: 'skin', mimeType: 'image/png', chunk: 'none' },
    { mimeType: 'image/webp', chunk: 'VP8L' },
  ];
  assert.deepEqual(losslessPictures(glb(pictures)), ['coat normal', 'skin', 'glb.images[3]'].map((name: string): LosslessPicture => ({ name, bytes: PICTURE_BYTES })));
});

void test('a model with no pictures of its own has none to shrink', (): void => {
  const json: Buffer = Buffer.from(JSON.stringify({ images: [{ uri: 'coat.webp' }], bufferViews: [] }));
  const head: Buffer = Buffer.alloc(20);
  head.writeUInt32LE(json.length, 12);
  assert.deepEqual(losslessPictures(new Uint8Array(Buffer.concat([head, json]))), []);
});
