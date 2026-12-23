import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from 'three';
import { layoutOf } from './vertex-layout.ts';

function shape(corners: number, uv: BufferAttribute | InterleavedBufferAttribute): BufferGeometry {
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(corners * 3), 3)).setAttribute('uv', uv);
}

void test('two shapes of different sizes with the same kind of data share a layout, whatever order it was added in', (): void => {
  const small: BufferGeometry = shape(3, new BufferAttribute(new Float32Array(6), 2));
  const large: BufferGeometry = new BufferGeometry().setAttribute('uv', new BufferAttribute(new Float32Array(18), 2)).setAttribute('position', new BufferAttribute(new Float32Array(27), 3));
  assert.equal(layoutOf(small), layoutOf(large));
});

void test('a layout tells number types, sizes, normalizing and interleaving apart', (): void => {
  const layouts: ReadonlySet<string> = new Set<string>([
    layoutOf(shape(3, new BufferAttribute(new Float32Array(6), 2))),
    layoutOf(shape(3, new BufferAttribute(new Uint16Array(6), 2))),
    layoutOf(shape(3, new BufferAttribute(new Uint16Array(6), 2, true))),
    layoutOf(shape(3, new BufferAttribute(new Float32Array(9), 3))),
    layoutOf(shape(3, new InterleavedBufferAttribute(new InterleavedBuffer(new Float32Array(12), 4), 2, 0))),
    layoutOf(shape(3, new InterleavedBufferAttribute(new InterleavedBuffer(new Float32Array(12), 4), 2, 2))),
  ]);
  assert.equal(layouts.size, 6);
});
