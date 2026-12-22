import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document } from '@gltf-transform/core';
import type { Accessor, Buffer as GltfBuffer, Primitive } from '@gltf-transform/core';
import { countCards, onStrip, removeMageCards } from './mage-hair-cards.ts';

const CARD_VERTICES: number = 46;

function woven(first: number): number[] {
  return Array.from({ length: CARD_VERTICES / 2 - 1 }, (_: unknown, row: number): number[] => {
    const at: number = first + (row + 1) * 2;
    return [at - 2, at - 1, at, at, at - 1, at + 1];
  }).flat();
}

function firstOfEach(accessor: Accessor): number[] {
  return Array.from({ length: accessor.getCount() }, (_: unknown, index: number): number => {
    const row: number[] = accessor.getElement(index, []);
    return row[0] ?? -1;
  });
}

void test('cards are counted by their weave and the count stops at the first other part', (): void => {
  const scalp: number[] = [0, 1, 2];
  assert.equal(countCards([...scalp, ...woven(3), ...woven(3 + CARD_VERTICES), 95, 96, 97], 3, 3), 2);
  assert.equal(countCards([...scalp, 3, 4, 5], 3, 3), 0);
});

void test('removing the cards keeps the locks that were stored after them', (): void => {
  const document: Document = new Document();
  const buffer: GltfBuffer = document.createBuffer();
  const count: number = 3 + CARD_VERTICES + 3;
  const positions: Accessor = document.createAccessor().setType('VEC3').setArray(new Float32Array(Array.from({ length: count }, (_: unknown, index: number): number[] => [index, 0, 0]).flat())).setBuffer(buffer);
  const morph: Accessor = positions.clone();
  const indices: Accessor = document.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2, ...woven(3), 49, 50, 51])).setBuffer(buffer);
  const part: Primitive = document.createPrimitive().setAttribute('POSITION', positions).setIndices(indices)
    .addTarget(document.createPrimitiveTarget().setAttribute('POSITION', morph))
    .setExtras({ scalpVertices: 3, scalpIndices: 3 });
  document.createMesh('hair').addPrimitive(part);
  removeMageCards(document);
  assert.deepEqual(firstOfEach(positions), [0, 1, 2, 49, 50, 51]);
  assert.deepEqual(firstOfEach(morph), [0, 1, 2, 49, 50, 51]);
  assert.deepEqual(firstOfEach(indices), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(part.getExtras(), { paintedCorners: 3 });
});

void test('a card is painted across the whole width of its strip', (): void => {
  const strip = { top: 0.1, bottom: 0.5, edges: [[0.2, 0.4], [0.25, 0.35], [0.3, 0.3]] } as const;
  assert.deepEqual(onStrip(strip, -1, 0), [0.2, 0.1]);
  const [u, v] = onStrip(strip, 1, 0.5);
  assert.ok(Math.abs(u - 0.35) < 1e-9 && Math.abs(v - 0.3) < 1e-9);
});
