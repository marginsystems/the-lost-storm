import type { Accessor, Primitive } from '@gltf-transform/core';
import { Document } from '@gltf-transform/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { addMissingNormals } from './model-normals.ts';

const ROOF_SHARED: readonly number[] = [0, 1, 0, 0, 1, 1, 1, 0, 0, -1, 0, 0];
const ROOF_SPLIT: readonly number[] = [0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, 1, 1];
const SLOPE: number = Math.SQRT1_2;

function shape(document: Document, points: readonly number[], corners: readonly number[]): Primitive {
  const primitive: Primitive = document
    .createPrimitive()
    .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(new Float32Array(points)))
    .setIndices(document.createAccessor().setType('SCALAR').setArray(new Uint16Array(corners)));
  document.createMesh('shape').addPrimitive(primitive);
  return primitive;
}

function normalsOf(primitive: Primitive): number[][] {
  const normals: Accessor = must(primitive.getAttribute('NORMAL') ?? undefined, 'the normals');
  return Array.from({ length: normals.getCount() }, (_: unknown, vertex: number): number[] => normals.getElement(vertex, []).map((part: number): number => Number(part.toFixed(4)) + 0));
}

void test('faces that share no corner keep a hard edge, each lit by its own direction', (): void => {
  const document: Document = new Document();
  const roof: Primitive = shape(document, ROOF_SPLIT, [0, 1, 2, 3, 4, 5]);
  assert.equal(addMissingNormals(document), 1);
  const slope: number = Number(SLOPE.toFixed(4));
  assert.deepEqual(normalsOf(roof), [...Array.from({ length: 3 }, (): number[] => [slope, slope, 0]), ...Array.from({ length: 3 }, (): number[] => [-slope, slope, 0])]);
});

void test('faces that share corners are lit smoothly across them', (): void => {
  const document: Document = new Document();
  const roof: Primitive = shape(document, ROOF_SHARED, [0, 1, 2, 0, 3, 1]);
  addMissingNormals(document);
  assert.deepEqual(normalsOf(roof).slice(0, 2), [[0, 1, 0], [0, 1, 0]]);
});

void test('a face with no area leaves its corners a usable direction', (): void => {
  const document: Document = new Document();
  const line: Primitive = shape(document, [0, 0, 0, 1, 0, 0, 2, 0, 0], [0, 1, 2]);
  addMissingNormals(document);
  assert.deepEqual(normalsOf(line), Array.from({ length: 3 }, (): number[] => [0, 1, 0]));
});

void test('a model that already has its light directions keeps them', (): void => {
  const document: Document = new Document();
  const roof: Primitive = shape(document, ROOF_SPLIT, [0, 1, 2, 3, 4, 5]);
  const own: Accessor = document.createAccessor().setType('VEC3').setArray(new Float32Array(ROOF_SPLIT.length).fill(1));
  roof.setAttribute('NORMAL', own);
  assert.equal(addMissingNormals(document), 0);
  assert.equal(roof.getAttribute('NORMAL'), own);
});
