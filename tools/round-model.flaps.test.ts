import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Face, Point, Shape } from './round-model.ts';
import { cornerNormals, dropFlaps, openEdges, roundOnce } from './round-model.ts';

const POINTS: readonly Point[] = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, 1, 0],
];

const BODY: readonly Face[] = [
  [0, 1, 2],
  [0, 3, 1],
  [0, 2, 3],
  [1, 3, 2],
];

const FOLD: Shape = {
  points: [
    [0, 0, 0],
    [0, 0, 1],
    [1, 0, 0],
    [-1, -0.6, 0.5],
    [-1.2, -1.7, 2.2],
  ],
  faces: [
    [0, 1, 2],
    [0, 3, 1],
    [1, 3, 4],
  ],
};

function roundBody(): Shape {
  const solid: Shape = { points: POINTS, faces: BODY };
  return roundOnce(roundOnce(roundOnce(solid, 0.35), 0.35), 0.35);
}

function normalsAt(shape: Shape, point: number, crease: number): ReadonlySet<string> {
  const corners: readonly (readonly [Point, Point, Point])[] = cornerNormals(shape, crease);
  const found: string[] = shape.faces.flatMap((face: Face, index: number): string[] => {
    const at: number = face.indexOf(point);
    const normal: Point | undefined = corners[index]?.[at === 2 ? 2 : at === 1 ? 1 : 0];
    return at < 0 || normal === undefined ? [] : [normal.map((value: number): string => value.toFixed(6)).join(',')];
  });
  return new Set<string>(found);
}

void test('a loose flap hanging on an edge is dropped and the body stays closed', (): void => {
  const body: Shape = roundBody();
  const [first]: readonly Face[] = body.faces;
  if (first === undefined) throw new Error('no faces');
  const flap: Face = [first[1], first[0], body.points.length];
  const torn: Shape = { points: [...body.points, [4, 4, 4]], faces: [...body.faces, flap] };
  assert.ok(openEdges(torn) > 0);
  const mended: Shape = dropFlaps(torn);
  assert.deepEqual(mended.faces, body.faces);
  assert.equal(openEdges(mended), 0);
});

void test('a body without flaps keeps every face', (): void => {
  const body: Shape = roundBody();
  assert.equal(dropFlaps(body).faces.length, body.faces.length);
});

void test('all faces that meet over soft edges share one normal at a point, however far the turn adds up', (): void => {
  assert.equal(normalsAt(FOLD, 1, 50).size, 1);
  assert.equal(normalsAt(FOLD, 1, 5).size, 3);
});
