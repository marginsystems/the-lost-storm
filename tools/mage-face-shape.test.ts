import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Document, type Accessor, type Primitive } from '@gltf-transform/core';
import { browLine, browOffset, faceOffset, facePart, facePieces, followFace, pointAt, sculptMageFace, tuftHolds, tuftOffset, type Point } from './mage-face-shape.ts';

const MILLIMETRE: number = 0.001;

function length(point: Point): number {
  return Math.hypot(...point);
}

interface Corner {
  readonly at: Point;
  readonly uv: readonly [number, number];
}

function patch([x, y, z]: Point, u: number, v: number, count: number): readonly Corner[] {
  return Array.from({ length: count }, (_: unknown, index: number): Corner => {
    const across: number = (index % 2) * 0.004;
    const up: number = Math.floor(index / 2) * 0.004;
    return { at: [x + across, y + up, z], uv: [u + across, v + up] };
  });
}

function filled(document: Document, type: 'VEC3' | 'VEC2', values: readonly (readonly number[])[]): Accessor {
  return document.createAccessor().setType(type).setArray(new Float32Array(values.flat()));
}

function strip(first: number, count: number): readonly number[] {
  return Array.from({ length: count - 2 }, (_: unknown, index: number): readonly number[] => [first + index, first + index + 1, first + index + 2]).flat();
}

function headDocument(): Document {
  const document: Document = new Document();
  document.createBuffer();
  const mesh = document.createMesh('body');
  const add = (texture: string, pieces: readonly (readonly Corner[])[]): void => {
    const corners: readonly Corner[] = pieces.flat();
    const indices: number[] = [];
    let first: number = 0;
    for (const piece of pieces) {
      indices.push(...strip(first, piece.length));
      first += piece.length;
    }
    mesh.addPrimitive(document.createPrimitive()
      .setMaterial(document.createMaterial().setBaseColorTexture(document.createTexture(texture)))
      .setAttribute('POSITION', filled(document, 'VEC3', corners.map(({ at }: Corner): Point => at)))
      .setAttribute('NORMAL', filled(document, 'VEC3', corners.map((): Point => [0, 0, 1])))
      .setAttribute('TEXCOORD_0', filled(document, 'VEC2', corners.map(({ uv }: Corner): readonly number[] => uv)))
      .setIndices(document.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)))
      .addTarget(document.createPrimitiveTarget('close_eyes').setAttribute('POSITION', filled(document, 'VEC3', corners.map((): Point => [0, -0.012, 0.001])))));
  };
  add('head_color', [
    patch([0.03, 1.32, 0.05], 0.4, 0.4, 24),
    patch([0.03, 1.401, 0.06], 0.6, 0.01, 6),
    patch([0.03, 1.38, 0.05], 0.6, 0.1, 12),
    patch([0.0314, 1.3886, 0.054], 0.85, 0.28, 6),
    patch([0.03, 1.375, 0.04], 0.95, 0.55, 6),
    patch([0, 1.324, 0.055], 0.5, 0.684, 4),
    patch([0, 1.33, 0.05], 0.5, 0.945, 6),
  ]);
  add('eyes_color', [patch([0.035, 1.375, 0.046], 0.7, 0.5, 6)]);
  return document;
}

function positionsOf(part: Primitive): readonly Point[] {
  const accessor: Accessor | null = part.getAttribute('POSITION');
  assert.ok(accessor !== null);
  return Array.from({ length: accessor.getCount() }, (_: unknown, index: number): Point => pointAt(accessor, index));
}

void test('the points her helmets are fitted to stay where they were', (): void => {
  for (const side of [-1, 1]) assert.ok(length(faceOffset([side * 0.0357, 1.377, 0.046])) < 0.2 * MILLIMETRE);
  for (let x: number = -0.07; x <= 0.07; x += 0.01) {
    for (let y: number = 1.388; y <= 1.46; y += 0.01) {
      for (let z: number = -0.03; z <= 0.015; z += 0.005) assert.equal(length(faceOffset([x, y, z])), 0);
    }
  }
});

void test('the reshape is mirrored, small, and keeps the mouth line', (): void => {
  for (let x: number = 0; x <= 0.066; x += 0.003) {
    for (let y: number = 1.297; y <= 1.45; y += 0.003) {
      const [dx, dy, dz]: Point = faceOffset([x, y, 0.05]);
      const [mx, my, mz]: Point = faceOffset([-x, y, 0.05]);
      assert.ok(Math.abs(dx + mx) < 1e-12 && Math.abs(dy - my) < 1e-12 && Math.abs(dz - mz) < 1e-12);
      assert.ok(Math.hypot(dx, dy, dz) < 5 * MILLIMETRE);
    }
  }
  const mouth: Point = faceOffset([0, 1.3246, 0.058]);
  assert.ok(Math.abs(mouth[1]) < MILLIMETRE);
  assert.ok(mouth[2] > 0 && mouth[2] < 2 * MILLIMETRE);
});

void test('a face shape still lands where the reshaped face puts its target', (): void => {
  const lid: Point = [0.045, 1.388, 0.05];
  const closing: Point = [0.001, -0.018, 0.002];
  const target: Point = [lid[0] + closing[0], lid[1] + closing[1], lid[2] + closing[2]];
  const moved: Point = followFace(lid, closing);
  const base: Point = faceOffset(lid);
  const wanted: Point = faceOffset(target);
  for (const axis of [0, 1, 2] as const) assert.ok(Math.abs(lid[axis] + base[axis] + moved[axis] - target[axis] - wanted[axis]) < 1e-12);
});

void test('her brows get taller, dip towards the nose and lift at the tail', (): void => {
  const top: Point = [0.03, 1.4065, 0.06];
  const low: Point = [0.03, 1.4034, 0.06];
  assert.ok(browOffset(top) - browOffset(low) > MILLIMETRE);
  assert.ok(browLine(0.02) < browLine(0.035) && browLine(0.035) < browLine(0.05));
});

void test('lash tufts shrink towards their root and the outer wing is left alone', (): void => {
  const tip: Point = [0.032, 1.3913, 0.0571];
  const by: Point = tuftOffset(tip);
  assert.ok(by[1] < 0 && by[2] < 0);
  assert.deepEqual(tuftOffset([0.0622, 1.3863, 0.0436]), [0, 0, 0]);
});

void test('a shortened lash tuft follows its own root through a face shape', (): void => {
  const document: Document = headDocument();
  const part: Primitive = facePart(document, 'head_color');
  const lid: Accessor | null | undefined = part.listTargets()[0]?.getAttribute('POSITION');
  assert.ok(lid !== null && lid !== undefined);
  const before: readonly Point[] = positionsOf(part);
  const holds = tuftHolds(before, facePieces(part));
  assert.ok(holds.size >= 3);
  for (const [index, { root }] of holds) if (index !== root) lid.setElement(index, [0, -0.012, 0.005]);
  const spread = (points: readonly Point[], at: number, from: number): number => (points[at]?.[2] ?? 0) + pointAt(lid, at)[2] - (points[from]?.[2] ?? 0) - pointAt(lid, from)[2];
  const wide: ReadonlyMap<number, number> = new Map([...holds].map(([index, { root }]): [number, number] => [index, spread(before, index, root)]));
  sculptMageFace(document);
  const after: readonly Point[] = positionsOf(part);
  for (const [index, { root }] of holds) {
    if (index === root) continue;
    assert.ok(spread(after, index, root) < (wide.get(index) ?? 0) * 0.8);
  }
});

void test('the head is sorted into its pieces', (): void => {
  const pieces: readonly string[] = facePieces(facePart(headDocument(), 'head_color'));
  assert.deepEqual([...new Set<string>(pieces)], ['skin', 'brow', 'lash', 'tuft', 'sclera', 'lipLine', 'other']);
  assert.equal(pieces.filter((piece: string): boolean => piece === 'skin').length, 24);
});

void test('sculpting twice changes nothing the second time', (): void => {
  const document: Document = headDocument();
  const before: readonly Point[] = positionsOf(facePart(document, 'head_color'));
  sculptMageFace(document);
  const once: readonly Point[] = positionsOf(facePart(document, 'head_color'));
  assert.notDeepEqual(once, before);
  sculptMageFace(document);
  assert.deepEqual(positionsOf(facePart(document, 'head_color')), once);
});
