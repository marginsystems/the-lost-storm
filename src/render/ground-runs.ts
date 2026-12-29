import type { BufferGeometry, FrustumArray, GeometryGroup, Material, Matrix4, Plane } from 'three';
import { Frustum, Mesh } from 'three';
import type { Work } from '../../sim/work.ts';

export const GROUND_RUNS = { strip: 20, cell: 8, bridge: 2400, least: 1000, trianglesPerStep: 8192, bandReach: 3 } as const;

const CORNERS: number = 3;
const EDGES: number = 6;
const TOP: number = 3;
const PLANE_LANES: number = 4;
const PLANES: number = 6;
const KEY_SPAN: number = 65536;

export interface GroundCells {
  readonly starts: Uint32Array;
  readonly bounds: Float64Array;
}

export interface GroundInCells {
  readonly indices: Uint32Array;
  readonly cells: GroundCells;
}

function acrossView(x: number, z: number): number {
  return (x - z) * Math.SQRT1_2;
}

function alongView(x: number, z: number): number {
  return (x + z) * Math.SQRT1_2;
}

function cellKey(positions: Float32Array, indices: Uint32Array, triangle: number): number {
  let x: number = 0;
  let z: number = 0;
  for (let corner: number = 0; corner < CORNERS; corner += 1) {
    const at: number = (indices[triangle * CORNERS + corner] ?? 0) * 3;
    x += positions[at] ?? 0;
    z += positions[at + 2] ?? 0;
  }
  const strip: number = Math.floor(alongView(x, z) / CORNERS / GROUND_RUNS.strip);
  const cell: number = Math.floor(acrossView(x, z) / CORNERS / GROUND_RUNS.cell);
  return strip * KEY_SPAN + cell;
}

function widen(bounds: Float64Array, cell: number, lane: number, value: number): void {
  const at: number = cell * EDGES + lane * 2;
  bounds[at] = Math.min(bounds[at] ?? value, value);
  bounds[at + 1] = Math.max(bounds[at + 1] ?? value, value);
}

function emptyBounds(count: number): Float64Array {
  return Float64Array.from({ length: count * EDGES }, (_: unknown, edge: number): number => (edge % 2 === 0 ? Infinity : -Infinity));
}

function includeCorner(bounds: Float64Array, cell: number, positions: Float32Array, vertex: number): void {
  const x: number = positions[vertex * 3] ?? 0;
  const z: number = positions[vertex * 3 + 2] ?? 0;
  widen(bounds, cell, 0, acrossView(x, z));
  widen(bounds, cell, 1, positions[vertex * 3 + 1] ?? 0);
  widen(bounds, cell, 2, alongView(x, z));
}

export function* trimOverlayWork(indices: Uint32Array, colors: Float32Array, cells: GroundCells | null): Work<Uint32Array> {
  const stride: number = GROUND_RUNS.trianglesPerStep * CORNERS;
  let next: number = 0;
  let band: number = 0;
  for (let at: number = 0; at < indices.length; at += CORNERS) {
    if (at > 0 && at % stride === 0) yield;
    if (cells !== null && cells.starts[band] === at) {
      cells.starts[band] = next;
      band += 1;
    }
    const a = indices[at];
    const b = indices[at + 1];
    const c = indices[at + 2];
    if (a === undefined || b === undefined || c === undefined) throw new Error('incomplete ground triangle');
    if (colors[a * 4 + 3] === 0 && colors[b * 4 + 3] === 0 && colors[c * 4 + 3] === 0) continue;
    if (next !== at) {
      indices[next] = a;
      indices[next + 1] = b;
      indices[next + 2] = c;
    }
    next += CORNERS;
  }
  if (cells !== null) cells.starts[band] = next;
  return next === indices.length ? indices : indices.subarray(0, next);
}

export function* orderedGroundWork(positions: Float32Array, indices: Uint32Array): Work<GroundInCells> {
  const offsets: number[] = [];
  let left: number = Infinity;
  let top: number = Infinity;
  const stride: number = GROUND_RUNS.trianglesPerStep * CORNERS;
  for (let at: number = 0; at < indices.length; at += CORNERS) {
    if (at % stride === 0) yield;
    const vertex: number = (indices[at] ?? 0) * 3;
    const x: number = positions[vertex] ?? 0;
    const z: number = positions[vertex + 2] ?? 0;
    if (Math.abs(x - left) <= GROUND_RUNS.bandReach && Math.abs(z - top) <= GROUND_RUNS.bandReach) continue;
    offsets.push(at);
    left = x;
    top = z;
  }
  const bounds: Float64Array = emptyBounds(offsets.length);
  offsets.push(indices.length);
  const starts: Uint32Array = Uint32Array.from(offsets);
  let cell: number = 0;
  for (let at: number = 0; at < indices.length; at += 1) {
    if (at % stride === 0) yield;
    if (starts[cell + 1] === at) cell += 1;
    includeCorner(bounds, cell, positions, indices[at] ?? 0);
  }
  return { indices, cells: { starts, bounds } };
}

export function* groundCellsWork(positions: Float32Array, indices: Uint32Array): Work<GroundInCells> {
  const triangles: number = indices.length / CORNERS;
  const keys: Float64Array = new Float64Array(triangles);
  const counts: Map<number, number> = new Map<number, number>();
  for (let triangle: number = 0; triangle < triangles; triangle += 1) {
    if (triangle % GROUND_RUNS.trianglesPerStep === 0) yield;
    const key: number = cellKey(positions, indices, triangle);
    keys[triangle] = key;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const order: readonly number[] = [...counts.keys()].toSorted((a: number, b: number): number => a - b);
  const starts: Uint32Array = new Uint32Array(order.length + 1);
  const cellOf: Map<number, number> = new Map<number, number>();
  for (const [cell, key] of order.entries()) {
    cellOf.set(key, cell);
    starts[cell + 1] = (starts[cell] ?? 0) + (counts.get(key) ?? 0) * CORNERS;
  }
  const next: Uint32Array = starts.slice();
  const ordered: Uint32Array = new Uint32Array(indices.length);
  const bounds: Float64Array = emptyBounds(order.length);
  for (let triangle: number = 0; triangle < triangles; triangle += 1) {
    if (triangle % GROUND_RUNS.trianglesPerStep === 0) yield;
    const cell: number = cellOf.get(keys[triangle] ?? 0) ?? 0;
    const to: number = next[cell] ?? 0;
    next[cell] = to + CORNERS;
    for (let corner: number = 0; corner < CORNERS; corner += 1) {
      const vertex: number = indices[triangle * CORNERS + corner] ?? 0;
      ordered[to + corner] = vertex;
      includeCorner(bounds, cell, positions, vertex);
    }
  }
  return { indices: ordered, cells: { starts, bounds } };
}

function turnPlanes(planes: readonly Plane[], world: Matrix4, turned: Float64Array): void {
  const e: readonly number[] = world.elements;
  const column = (plane: Plane, at: number): number => plane.normal.x * (e[at] ?? 0) + plane.normal.y * (e[at + 1] ?? 0) + plane.normal.z * (e[at + 2] ?? 0);
  for (const [index, plane] of planes.entries()) {
    const x: number = column(plane, 0);
    const z: number = column(plane, 8);
    turned[index * PLANE_LANES] = acrossView(x, z);
    turned[index * PLANE_LANES + 1] = column(plane, 4);
    turned[index * PLANE_LANES + 2] = alongView(x, z);
    turned[index * PLANE_LANES + 3] = column(plane, 12) + plane.constant;
  }
}

function cellSeen(bounds: Float64Array, cell: number, planes: Float64Array): boolean {
  const box: number = cell * EDGES;
  for (let plane: number = 0; plane < planes.length; plane += PLANE_LANES) {
    let reach: number = planes[plane + 3] ?? 0;
    for (let lane: number = 0; lane < 3; lane += 1) {
      const slope: number = planes[plane + lane] ?? 0;
      reach += slope * (bounds[box + lane * 2 + (slope > 0 ? 1 : 0)] ?? 0);
    }
    if (reach < 0) return false;
  }
  return true;
}

export function entirelyBelow(cells: GroundCells | null, height: number): boolean {
  if (cells === null || cells.bounds.length === 0) return false;
  for (let at: number = TOP; at < cells.bounds.length; at += EDGES) if ((cells.bounds[at] ?? Infinity) >= height) return false;
  return true;
}

export function groundInView(geometry: BufferGeometry, cells: GroundCells, look: Material): Mesh {
  const { starts, bounds } = cells;
  const count: number = starts.length - 1;
  const whole: GeometryGroup = { start: 0, count: starts[count] ?? 0, materialIndex: 0 };
  const spare: GeometryGroup[] = [];
  const planes: Float64Array = new Float64Array(PLANES * PLANE_LANES);
  const mesh: Mesh = new Mesh<BufferGeometry, Material[]>(geometry, [look]);
  geometry.groups = [whole];
  mesh.intersectsFrustum = (frustum: Frustum | FrustumArray): boolean => {
    const runs: GeometryGroup[] = geometry.groups;
    runs.length = 0;
    if (!(frustum instanceof Frustum)) {
      runs.push(whole);
      return true;
    }
    turnPlanes(frustum.planes, mesh.matrixWorld, planes);
    let last: GeometryGroup | null = null;
    for (let cell: number = 0; cell < count; cell += 1) {
      if (!cellSeen(bounds, cell, planes)) continue;
      const from: number = starts[cell] ?? 0;
      const to: number = starts[cell + 1] ?? from;
      if (last !== null && from - last.start - last.count <= GROUND_RUNS.bridge * CORNERS) {
        last.count = to - last.start;
        continue;
      }
      last = spare[runs.length] ?? { start: 0, count: 0, materialIndex: 0 };
      spare[runs.length] = last;
      last.start = from;
      last.count = to - from;
      runs.push(last);
    }
    return runs.length > 0;
  };
  return mesh;
}

export function groundWhenSeen(geometry: BufferGeometry, cells: GroundCells, look: Material): Mesh {
  const { starts, bounds } = cells;
  const planes: Float64Array = new Float64Array(PLANES * PLANE_LANES);
  const mesh: Mesh = new Mesh(geometry, look);
  mesh.intersectsFrustum = (frustum: Frustum | FrustumArray): boolean => {
    if (!(frustum instanceof Frustum)) {
      geometry.setDrawRange(0, Infinity);
      return true;
    }
    turnPlanes(frustum.planes, mesh.matrixWorld, planes);
    let first: number = 0;
    let last: number = starts.length - 2;
    while (first <= last && !cellSeen(bounds, first, planes)) first += 1;
    if (first > last) return false;
    while (last > first && !cellSeen(bounds, last, planes)) last -= 1;
    const start: number = starts[first] ?? 0;
    geometry.setDrawRange(start, (starts[last + 1] ?? start) - start);
    return true;
  };
  return mesh;
}
