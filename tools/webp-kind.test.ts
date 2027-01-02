import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLosslessWebp } from './webp-kind.ts';

interface Chunk {
  readonly name: string;
  readonly size: number;
}

function webp(chunks: readonly Chunk[]): Uint8Array {
  const body: Buffer = Buffer.concat(
    chunks.map(({ name, size }: Chunk): Buffer => {
      const chunk: Buffer = Buffer.alloc(8 + size + (size % 2));
      chunk.write(name, 0, 'latin1');
      chunk.writeUInt32LE(size, 4);
      return chunk;
    }),
  );
  const head: Buffer = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  head.write('WEBP', 8, 'latin1');
  return new Uint8Array(Buffer.concat([head, body]));
}

void test('a picture stored without loss is told from one stored with it', (): void => {
  assert.equal(isLosslessWebp(webp([{ name: 'VP8L', size: 30 }])), true);
  assert.equal(isLosslessWebp(webp([{ name: 'VP8 ', size: 30 }])), false);
});

void test('the kind is found behind the extended header and past a chunk of odd length', (): void => {
  assert.equal(isLosslessWebp(webp([{ name: 'VP8X', size: 10 }, { name: 'ICCP', size: 7 }, { name: 'VP8L', size: 30 }])), true);
  assert.equal(isLosslessWebp(webp([{ name: 'VP8X', size: 10 }, { name: 'ALPH', size: 9 }, { name: 'VP8 ', size: 30 }])), false);
});

void test('bytes that are no WebP picture are not lossless WebP', (): void => {
  assert.equal(isLosslessWebp(new Uint8Array()), false);
  assert.equal(isLosslessWebp(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), false);
});
