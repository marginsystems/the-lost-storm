import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Accessor, Document, Primitive } from '@gltf-transform/core';
import { Document as GltfDocument } from '@gltf-transform/core';
import type { Face, Point, RoundOptions, RoundReport, Shape } from './round-model.ts';
import { boundsOf, cornerNormals, DEFAULT_ROUND, openEdges, roundDocument, roundOnce, roundShape, weldShape } from './round-model.ts';

const CORNERS: readonly Point[] = [
  [0, 0, 0],
  [2, 0, 0],
  [2, 1, 0],
  [0, 1, 0],
  [0, 0, 3],
  [2, 0, 3],
  [2, 1, 3],
  [0, 1, 3],
];

const SIDES: readonly Face[] = [
  [0, 2, 1],
  [0, 3, 2],
  [4, 5, 6],
  [4, 6, 7],
  [0, 1, 5],
  [0, 5, 4],
  [3, 7, 6],
  [3, 6, 2],
  [0, 4, 7],
  [0, 7, 3],
  [1, 2, 6],
  [1, 6, 5],
];

const BLOCK: Shape = { points: CORNERS, faces: SIDES };
const OPTIONS: RoundOptions = { ...DEFAULT_ROUND, triangles: 120, error: 1 };

function at<T>(rows: readonly T[], index: number): T {
  const row: T | undefined = rows[index];
  if (row === undefined) throw new Error(`nothing at ${index}`);
  return row;
}

function splitBlock(): Shape {
  const points: Point[] = SIDES.flatMap((face: Face): Point[] => face.map((corner: number): Point => at(CORNERS, corner)));
  return { points, faces: SIDES.map((_: Face, index: number): Face => [index * 3, index * 3 + 1, index * 3 + 2]) };
}

function sharpest(shape: Shape): number {
  const flat: readonly Point[] = cornerNormals(shape, 0.01).map((corners: readonly [Point, Point, Point]): Point => corners[0]);
  const sides: Map<string, number[]> = new Map<string, number[]>();
  shape.faces.forEach(([a, b, c]: Face, index: number): void => {
    for (const [from, to] of [[a, b], [b, c], [c, a]] satisfies [number, number][]) {
      const key: string = `${Math.min(from, to)},${Math.max(from, to)}`;
      sides.set(key, [...(sides.get(key) ?? []), index]);
    }
  });
  const turns: number[] = [...sides.values()].map((faces: number[]): number => {
    const one: Point = at(flat, at(faces, 0));
    const two: Point = at(flat, at(faces, 1));
    return one[0] * two[0] + one[1] * two[1] + one[2] * two[2];
  });
  return (Math.acos(Math.max(-1, Math.min(...turns))) * 180) / Math.PI;
}

function blockDocument(): { readonly document: Document; readonly primitive: Primitive } {
  const document: Document = new GltfDocument();
  const buffer = document.createBuffer();
  const split: Shape = splitBlock();
  const primitive: Primitive = document
    .createPrimitive()
    .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(Float32Array.from(split.points.flat())).setBuffer(buffer))
    .setAttribute('TEXCOORD_0', document.createAccessor().setType('VEC2').setArray(new Float32Array(split.points.length * 2)).setBuffer(buffer))
    .setIndices(document.createAccessor().setType('SCALAR').setArray(Uint16Array.from(split.faces.flat())).setBuffer(buffer))
    .setMaterial(document.createMaterial('stone').setBaseColorTexture(document.createTexture('picture')));
  document.createMesh('block').addPrimitive(primitive);
  return { document, primitive };
}

void test('points split along a seam are joined again, so the shape is closed', (): void => {
  const split: Shape = splitBlock();
  assert.equal(openEdges(split), SIDES.length * 3);
  const joined: Shape = weldShape(split.points, split.faces, 0.002);
  assert.equal(joined.points.length, CORNERS.length);
  assert.equal(openEdges(joined), 0);
});

void test('one round makes four faces of each, softens the hard edges and leaves no hole', (): void => {
  const round: Shape = roundOnce(BLOCK, 0.35);
  assert.equal(round.faces.length, BLOCK.faces.length * 4);
  assert.equal(openEdges(round), 0);
  assert.ok(sharpest(round) < sharpest(BLOCK));
});

void test('a rounded shape keeps the size and the seat of the original', (): void => {
  const round: Shape = roundShape(BLOCK, { ...OPTIONS, triangles: 10_000 });
  const [low, high]: readonly [Point, Point] = boundsOf(round.points);
  const [lowBefore, highBefore]: readonly [Point, Point] = boundsOf(BLOCK.points);
  for (const axis of [0, 1, 2] satisfies (0 | 1 | 2)[]) {
    assert.ok(Math.abs(low[axis] - lowBefore[axis]) < 1e-9);
    assert.ok(Math.abs(high[axis] - highBefore[axis]) < 1e-9);
  }
});

void test('shading runs smooth over a gentle turn and stays split over a hard edge', (): void => {
  const hard: Set<string> = new Set<string>(cornerNormals(BLOCK, 38).flat().map((normal: Point): string => normal.join(',')));
  assert.equal(hard.size, 6);
  const soft: Set<string> = new Set<string>(cornerNormals(BLOCK, 120).flat().map((normal: Point): string => normal.join(',')));
  assert.ok(soft.size > 6);
});

void test('a model comes out within its triangle count, with fresh shading and without its pictures', async (): Promise<void> => {
  const { document, primitive } = blockDocument();
  const report: RoundReport = await roundDocument(document, OPTIONS);
  const indices: Accessor | null = primitive.getIndices();
  assert.equal(report.before, SIDES.length);
  assert.equal(report.open, 0);
  assert.ok(report.after > SIDES.length && report.after <= OPTIONS.triangles);
  assert.equal(indices?.getCount(), report.after * 3);
  assert.deepEqual(primitive.listSemantics().toSorted(), ['NORMAL', 'POSITION']);
  assert.equal(document.getRoot().listTextures().length, 0);
  assert.equal(primitive.getMaterial()?.getName(), 'stone');
});

void test('a loose point that no face uses stays where it is instead of spoiling the shape', (): void => {
  const loose: Point = [9, 9, 9];
  const { points } = roundOnce({ points: [...CORNERS, loose], faces: SIDES }, DEFAULT_ROUND.keep);
  assert.deepEqual(points[CORNERS.length], loose);
  assert.ok(points.flat().every(Number.isFinite));
});
