import type { Accessor, Document } from '@gltf-transform/core';
import { Primitive } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';

export interface RoundOptions {
  readonly levels: number;
  readonly keep: number;
  readonly grid: number;
  readonly crease: number;
  readonly triangles: number;
  readonly error: number;
}

export interface RoundReport {
  readonly before: number;
  readonly after: number;
  readonly open: number;
}

export type Point = readonly [number, number, number];
export type Face = readonly [number, number, number];

export interface Shape {
  readonly points: readonly Point[];
  readonly faces: readonly Face[];
}

interface Edge {
  readonly from: number;
  readonly to: number;
  readonly across: number[];
}

const FLAP: number = 0.01;

export const DEFAULT_ROUND: RoundOptions = { levels: 2, keep: 0.35, grid: 0.002, crease: 50, triangles: 1800, error: 0.02 };

const LOOP = {
  edgeNear: 3 / 8,
  edgeAcross: 1 / 8,
  pointThree: 3 / 16,
  pointMany: 3 / 8,
  three: 3,
  closed: 2,
} as const;

const TRIANGLE = 3;
const DEGREE = Math.PI / 180;

function pick<T>(rows: readonly T[], index: number): T {
  const row: T | undefined = rows[index];
  if (row === undefined) throw new Error(`nothing at ${index} of ${rows.length}`);
  return row;
}

function sum(a: Point, b: Point): Point {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scaled(a: Point, by: number): Point {
  return [a[0] * by, a[1] * by, a[2] * by];
}

function between(a: Point, b: Point, share: number): Point {
  return sum(scaled(a, 1 - share), scaled(b, share));
}

function dot(a: Point, b: Point): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function unit(a: Point): Point {
  const length: number = Math.hypot(a[0], a[1], a[2]);
  return scaled(a, length === 0 ? 1 : 1 / length);
}

function faceNormal(shape: Shape, [a, b, c]: Face): Point {
  const from: Point = pick(shape.points, a);
  const u: Point = sum(pick(shape.points, b), scaled(from, -1));
  const v: Point = sum(pick(shape.points, c), scaled(from, -1));
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a},${b}` : `${b},${a}`;
}

function edgesOf(faces: readonly Face[]): Map<string, Edge> {
  const edges: Map<string, Edge> = new Map<string, Edge>();
  for (const [a, b, c] of faces) {
    for (const [from, to, across] of [[a, b, c], [b, c, a], [c, a, b]] satisfies Face[]) {
      const key: string = edgeKey(from, to);
      const edge: Edge = edges.get(key) ?? { from, to, across: [] };
      edge.across.push(across);
      edges.set(key, edge);
    }
  }
  return edges;
}

export function openEdges(shape: Shape): number {
  return [...edgesOf(shape.faces).values()].filter((edge: Edge): boolean => edge.across.length !== LOOP.closed).length;
}

export function weldShape(points: readonly Point[], faces: readonly Face[], grid: number): Shape {
  const seen: Map<string, number> = new Map<string, number>();
  const kept: Point[] = [];
  const moved: number[] = points.map((point: Point): number => {
    const key: string = point.map((value: number): number => Math.round(value / grid)).join(',');
    const known: number | undefined = seen.get(key);
    if (known !== undefined) return known;
    seen.set(key, kept.length);
    kept.push(point);
    return kept.length - 1;
  });
  const whole: Face[] = faces.map(([a, b, c]: Face): Face => [pick(moved, a), pick(moved, b), pick(moved, c)]);
  return { points: kept, faces: whole.filter(([a, b, c]: Face): boolean => a !== b && b !== c && c !== a) };
}

export function roundOnce(shape: Shape, keep: number): Shape {
  const edges: Map<string, Edge> = edgesOf(shape.faces);
  const near: Set<number>[] = shape.points.map((): Set<number> => new Set<number>());
  const held: Set<number> = new Set<number>();
  for (const { from, to, across } of edges.values()) {
    pick(near, from).add(to);
    pick(near, to).add(from);
    if (across.length === LOOP.closed) continue;
    held.add(from);
    held.add(to);
  }
  const points: Point[] = shape.points.map((point: Point, index: number): Point => {
    const around: number[] = [...pick(near, index)];
    if (held.has(index) || around.length === 0) return point;
    const pull: number = around.length === LOOP.three ? LOOP.pointThree : LOOP.pointMany / around.length;
    const soft: Point = around.reduce((total: Point, other: number): Point => sum(total, scaled(pick(shape.points, other), pull)), scaled(point, 1 - around.length * pull));
    return between(soft, point, keep);
  });
  const middles: Map<string, number> = new Map<string, number>();
  for (const [key, { from, to, across }] of edges) {
    const ends: Point = sum(pick(shape.points, from), pick(shape.points, to));
    const half: Point = scaled(ends, 1 / 2);
    middles.set(key, points.length);
    if (across.length !== LOOP.closed) {
      points.push(half);
      continue;
    }
    const sides: Point = sum(pick(shape.points, pick(across, 0)), pick(shape.points, pick(across, 1)));
    points.push(between(sum(scaled(ends, LOOP.edgeNear), scaled(sides, LOOP.edgeAcross)), half, keep));
  }
  const middle = (a: number, b: number): number => {
    const found: number | undefined = middles.get(edgeKey(a, b));
    if (found === undefined) throw new Error(`no edge from ${a} to ${b}`);
    return found;
  };
  const faces: Face[] = shape.faces.flatMap(([a, b, c]: Face): Face[] => {
    const x: number = middle(a, b);
    const y: number = middle(b, c);
    const z: number = middle(c, a);
    return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]];
  });
  return { points, faces };
}

export function boundsOf(points: readonly Point[]): readonly [Point, Point] {
  const low: [number, number, number] = [Infinity, Infinity, Infinity];
  const high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const [x, y, z] of points) {
    low[0] = Math.min(low[0], x);
    low[1] = Math.min(low[1], y);
    low[2] = Math.min(low[2], z);
    high[0] = Math.max(high[0], x);
    high[1] = Math.max(high[1], y);
    high[2] = Math.max(high[2], z);
  }
  return [low, high];
}

function along(value: number, start: number, end: number, first: number, last: number): number {
  return end === start ? value : first + ((value - start) / (end - start)) * (last - first);
}

function fitTo(shape: Shape, [low, high]: readonly [Point, Point]): Shape {
  const [from, to]: readonly [Point, Point] = boundsOf(shape.points);
  const points: Point[] = shape.points.map(([x, y, z]: Point): Point => [along(x, from[0], to[0], low[0], high[0]), along(y, from[1], to[1], low[1], high[1]), along(z, from[2], to[2], low[2], high[2])]);
  return { points, faces: shape.faces };
}

function thin(shape: Shape, triangles: number, error: number): Shape {
  if (shape.faces.length <= triangles) return shape;
  const [kept]: [Uint32Array, number] = MeshoptSimplifier.simplify(Uint32Array.from(shape.faces.flat()), Float32Array.from(shape.points.flat()), TRIANGLE, triangles * TRIANGLE, error, ['LockBorder']);
  const flat: readonly number[] = [...kept];
  return { points: shape.points, faces: Array.from({ length: flat.length / TRIANGLE }, (_: unknown, face: number): Face => [pick(flat, face * TRIANGLE), pick(flat, face * TRIANGLE + 1), pick(flat, face * TRIANGLE + 2)]) };
}

function facesByEdge(shape: Shape): ReadonlyMap<string, readonly number[]> {
  const sides: Map<string, number[]> = new Map<string, number[]>();
  shape.faces.forEach(([a, b, c]: Face, index: number): void => {
    for (const key of [edgeKey(a, b), edgeKey(b, c), edgeKey(c, a)]) {
      const known: number[] | undefined = sides.get(key);
      if (known === undefined) sides.set(key, [index]);
      else known.push(index);
    }
  });
  return sides;
}

function partOf(roots: number[], index: number): number {
  let part: number = index;
  while (pick(roots, part) !== part) part = pick(roots, part);
  roots[index] = part;
  return part;
}

export function dropFlaps(shape: Shape): Shape {
  const roots: number[] = shape.faces.map((_: Face, index: number): number => index);
  for (const [one, two, ...more] of facesByEdge(shape).values()) {
    if (one !== undefined && two !== undefined && more.length === 0) roots[partOf(roots, one)] = partOf(roots, two);
  }
  const parts: readonly number[] = roots.map((_: number, index: number): number => partOf(roots, index));
  const sizes: Map<number, number> = new Map<number, number>();
  for (const part of parts) sizes.set(part, (sizes.get(part) ?? 0) + 1);
  const least: number = shape.faces.length * FLAP;
  return { points: shape.points, faces: shape.faces.filter((_: Face, index: number): boolean => (sizes.get(pick(parts, index)) ?? 0) >= least) };
}

export function roundShape(shape: Shape, options: RoundOptions): Shape {
  const bounds: readonly [Point, Point] = boundsOf(shape.points);
  let round: Shape = shape;
  for (let level = 0; level < options.levels; level += 1) round = roundOnce(round, options.keep);
  return fitTo(dropFlaps(thin(round, options.triangles, options.error)), bounds);
}

function smoothSides(shape: Shape, flats: readonly Point[], least: number): ReadonlyMap<string, readonly number[]> {
  const sides: Map<string, readonly number[]> = new Map<string, readonly number[]>();
  for (const [key, faces] of facesByEdge(shape)) {
    const [one, two]: readonly number[] = faces;
    if (faces.length === LOOP.closed && one !== undefined && two !== undefined && dot(pick(flats, one), pick(flats, two)) >= least) sides.set(key, faces);
  }
  return sides;
}

function fanAround(shape: Shape, sides: ReadonlyMap<string, readonly number[]>, point: number, start: number): readonly number[] {
  const fan: Set<number> = new Set<number>([start]);
  for (const index of fan) {
    for (const other of pick(shape.faces, index)) {
      if (other === point) continue;
      for (const next of sides.get(edgeKey(point, other)) ?? []) fan.add(next);
    }
  }
  return [...fan];
}

export function cornerNormals(shape: Shape, crease: number): readonly (readonly [Point, Point, Point])[] {
  const areas: Point[] = shape.faces.map((face: Face): Point => faceNormal(shape, face));
  const sides: ReadonlyMap<string, readonly number[]> = smoothSides(shape, areas.map(unit), Math.cos(crease * DEGREE));
  return shape.faces.map(([a, b, c]: Face, index: number): readonly [Point, Point, Point] => {
    const at = (point: number): Point => unit(fanAround(shape, sides, point, index).reduce((total: Point, face: number): Point => sum(total, pick(areas, face)), [0, 0, 0]));
    return [at(a), at(b), at(c)];
  });
}

function pointsOf(accessor: Accessor): Point[] {
  return Array.from({ length: accessor.getCount() }, (_: unknown, index: number): Point => {
    const row: number[] = accessor.getElement(index, []);
    return [pick(row, 0), pick(row, 1), pick(row, 2)];
  });
}

function facesOf(accessor: Accessor): Face[] {
  return Array.from({ length: accessor.getCount() / TRIANGLE }, (_: unknown, face: number): Face => [accessor.getScalar(face * TRIANGLE), accessor.getScalar(face * TRIANGLE + 1), accessor.getScalar(face * TRIANGLE + 2)]);
}

function writeShape(document: Document, primitive: Primitive, shape: Shape, crease: number): void {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const seen: Map<string, number> = new Map<string, number>();
  const corners: readonly (readonly [Point, Point, Point])[] = cornerNormals(shape, crease);
  shape.faces.forEach((face: Face, index: number): void => {
    face.forEach((point: number, corner: number): void => {
      const normal: Point = pick(pick(corners, index), corner);
      const key: string = `${point}:${normal.map((value: number): string => value.toFixed(3)).join(',')}`;
      const known: number | undefined = seen.get(key);
      indices.push(known ?? seen.size);
      if (known !== undefined) return;
      seen.set(key, seen.size);
      positions.push(...pick(shape.points, point));
      normals.push(...normal);
    });
  });
  const buffer = document.getRoot().listBuffers()[0] ?? document.createBuffer();
  for (const semantic of primitive.listSemantics()) primitive.setAttribute(semantic, null);
  primitive.setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(Float32Array.from(positions)).setBuffer(buffer));
  primitive.setAttribute('NORMAL', document.createAccessor().setType('VEC3').setArray(Float32Array.from(normals)).setBuffer(buffer));
  primitive.setIndices(document.createAccessor().setType('SCALAR').setArray(Uint16Array.from(indices)).setBuffer(buffer));
}

export async function roundDocument(document: Document, options: RoundOptions): Promise<RoundReport> {
  await MeshoptSimplifier.ready;
  let before: number = 0;
  let after: number = 0;
  let open: number = 0;
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const position: Accessor | null = primitive.getAttribute('POSITION');
      const indices: Accessor | null = primitive.getIndices();
      if (position === null || indices === null || primitive.getMode() !== Primitive.Mode.TRIANGLES) continue;
      const welded: Shape = weldShape(pointsOf(position), facesOf(indices), options.grid);
      const round: Shape = roundShape(welded, options);
      writeShape(document, primitive, round, options.crease);
      before += indices.getCount() / TRIANGLE;
      after += round.faces.length;
      open += openEdges(welded);
    }
  }
  for (const texture of document.getRoot().listTextures()) texture.dispose();
  return { before, after, open };
}
