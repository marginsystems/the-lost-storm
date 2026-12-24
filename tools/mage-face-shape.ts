import type { Accessor, Document, Mesh, Primitive } from '@gltf-transform/core';

export type Point = readonly [x: number, y: number, z: number];

interface Brush {
  readonly at: readonly [x: number, y: number];
  readonly size: readonly [x: number, y: number];
  readonly by: Point;
}

const BODY_MESH: string = 'body';
const FACE_MATERIALS: readonly string[] = ['head_color', 'eyes_color'];

export const FACE_SHAPE = {
  frontFrom: 0.015,
  frontTo: 0.038,
  chinFrom: 1.334,
  chinTo: 1.298,
  chinDrop: 0.003,
  slimFrom: 1.352,
  slimTo: 1.312,
  slim: 0.055,
  browStart: 1.4,
  browRise: 0.0073,
  browHeight: 1.7,
  browLower: 0.0009,
  browTail: 0.0009,
  browFrom: 0.0199,
  browTo: 0.0513,
  smoothNormals: 0.6,
  domeCentre: [0, 1.372, -0.006],
  domeRadii: [0.066, 0.092, 0.07],
} as const;

const BRUSHES: readonly Brush[] = [
  { at: [0, 1.3478], size: [0.0052, 0.0044], by: [0, 0.0005, -0.0021] },
  { at: [0, 1.3625], size: [0.0062, 0.0085], by: [0, 0, 0.0016] },
  { at: [0.0052, 1.3462], size: [0.0034, 0.0032], by: [0.0003, 0, 0.0013] },
  { at: [0.0034, 1.3288], size: [0.0062, 0.0024], by: [0, 0.0005, 0.0013] },
  { at: [0, 1.3222], size: [0.0074, 0.0026], by: [0, -0.0006, 0.0018] },
  { at: [0.0535, 1.38], size: [0.0105, 0.0105], by: [0.0004, 0.0017, 0] },
  { at: [0.046, 1.3545], size: [0.0125, 0.0085], by: [0.0006, 0, 0.0011] },
  { at: [0.0375, 1.3335], size: [0.0125, 0.0095], by: [-0.001, 0, -0.0012] },
];

function smoothstep(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function faceOffset([x, y, z]: Point): Point {
  const f = FACE_SHAPE;
  const side: number = Math.sign(x);
  const across: number = Math.abs(x);
  const front: number = smoothstep(f.frontFrom, f.frontTo, z);
  let dx: number = -x * f.slim * smoothstep(f.slimFrom, f.slimTo, y);
  let dy: number = -f.chinDrop * smoothstep(f.chinFrom, f.chinTo, y);
  let dz: number = 0;
  for (const { at, size, by } of BRUSHES) {
    const near: number = Math.exp(-(((across - at[0]) / size[0]) ** 2) - ((y - at[1]) / size[1]) ** 2);
    dx += side * by[0] * near;
    dy += by[1] * near;
    dz += by[2] * near;
  }
  return [dx * front, dy * front, dz * front];
}

function browAlong(across: number): number {
  return Math.min(1, Math.max(0, (across - FACE_SHAPE.browFrom) / (FACE_SHAPE.browTo - FACE_SHAPE.browFrom)));
}

function browShift(along: number): number {
  return FACE_SHAPE.browTail * along * along - FACE_SHAPE.browLower * (1 - along);
}

function browAuthored(along: number): number {
  return FACE_SHAPE.browStart + FACE_SHAPE.browRise * (1 - (1 - along) ** 2.2);
}

export function browLine(across: number): number {
  const along: number = browAlong(across);
  return browAuthored(along) + browShift(along);
}

export function browOffset([x, y]: Point): number {
  const along: number = browAlong(Math.abs(x));
  return (y - browAuthored(along)) * (FACE_SHAPE.browHeight - 1) + browShift(along);
}

export function domeNormal([x, y, z]: Point): Point {
  const [cx, cy, cz] = FACE_SHAPE.domeCentre;
  const [rx, ry, rz] = FACE_SHAPE.domeRadii;
  return unit([(x - cx) / rx ** 2, (y - cy) / ry ** 2, (z - cz) / rz ** 2]);
}

export function featureShare([x, y, z]: Point): number {
  const across: number = Math.abs(x);
  const nose: number = Math.exp(-((across / 0.011) ** 4) - ((y - 1.351) / 0.014) ** 4);
  const mouth: number = Math.exp(-((across / 0.017) ** 4) - ((y - 1.3255) / 0.009) ** 4);
  const eye: number = Math.exp(-(((across - 0.037) / 0.024) ** 4) - ((y - 1.38) / 0.013) ** 4);
  return Math.max(nose, mouth, eye, 1 - smoothstep(0.004, 0.03, z));
}

export function unit([x, y, z]: Point): Point {
  const length: number = Math.hypot(x, y, z);
  return length === 0 ? [0, 0, 1] : [x / length, y / length, z / length];
}

function required(accessor: Accessor | null | undefined): Accessor {
  if (accessor === null || accessor === undefined) throw new Error('Missing face attribute');
  return accessor;
}

export function pointAt(accessor: Accessor, index: number): Point {
  const [x = 0, y = 0, z = 0]: number[] = accessor.getElement(index, []);
  return [x, y, z];
}

export function faceIndices(part: Primitive): readonly number[] {
  const indices: Accessor = required(part.getIndices());
  return Array.from({ length: indices.getCount() }, (_: unknown, at: number): number => indices.getScalar(at));
}

export function facePart(document: Document, texture: string): Primitive {
  const found: Primitive | undefined = document.getRoot().listMeshes()
    .filter((mesh: Mesh): boolean => mesh.getName() === BODY_MESH)
    .flatMap((mesh: Mesh): Primitive[] => mesh.listPrimitives())
    .find((part: Primitive): boolean => part.getMaterial()?.getBaseColorTexture()?.getName() === texture);
  if (found === undefined) throw new Error(`Missing face part ${texture}`);
  return found;
}

export function weldedNormals(positions: readonly Point[], indices: readonly number[]): readonly Point[] {
  const sums: Map<string, [number, number, number]> = new Map<string, [number, number, number]>();
  const keyOf = ([x, y, z]: Point): string => [x, y, z].map((value: number): number => Math.round(value * 50000)).join();
  for (let start: number = 0; start + 2 < indices.length; start += 3) {
    const corners: readonly Point[] = [0, 1, 2].map((step: number): Point => positions[indices[start + step] ?? 0] ?? [0, 0, 0]);
    const [a, b, c] = corners;
    if (a === undefined || b === undefined || c === undefined) continue;
    const u: Point = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: Point = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const face: Point = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const corner of corners) {
      const sum: [number, number, number] = sums.get(keyOf(corner)) ?? [0, 0, 0];
      sums.set(keyOf(corner), [sum[0] + face[0], sum[1] + face[1], sum[2] + face[2]]);
    }
  }
  return positions.map((point: Point): Point => unit(sums.get(keyOf(point)) ?? [0, 0, 1]));
}

export type FacePiece = 'skin' | 'brow' | 'lash' | 'tuft' | 'sclera' | 'lipLine' | 'other';

const PIECES = {
  browBelow: 0.047,
  lashBelow: 0.37,
  scleraFrom: 0.52,
  scleraTo: 0.64,
  lipLineFrom: 0.68,
  lipLineTo: 0.695,
  lipLineCentre: 0.11,
  tuftPoints: 10,
} as const;

function groupOf(parents: number[], index: number): number {
  let at: number = index;
  while (parents[at] !== at) at = parents[at] ?? at;
  parents[index] = at;
  return at;
}

function join(parents: number[], first: number, second: number): void {
  parents[groupOf(parents, first)] = groupOf(parents, second);
}

function pieceAt(u: number, v: number): FacePiece {
  if (v < PIECES.browBelow) return 'brow';
  if (v < PIECES.lashBelow) return 'lash';
  if (v > PIECES.scleraFrom && v < PIECES.scleraTo) return 'sclera';
  if (v > PIECES.lipLineFrom && v < PIECES.lipLineTo && Math.abs(u - 0.5) < PIECES.lipLineCentre) return 'lipLine';
  return 'other';
}

export function facePieces(part: Primitive): readonly FacePiece[] {
  const positions: Accessor = required(part.getAttribute('POSITION'));
  const uv: Accessor = required(part.getAttribute('TEXCOORD_0'));
  const indices: readonly number[] = faceIndices(part);
  const parents: number[] = Array.from({ length: positions.getCount() }, (_: unknown, index: number): number => index);
  for (let start: number = 0; start + 2 < indices.length; start += 3) {
    join(parents, indices[start] ?? 0, indices[start + 1] ?? 0);
    join(parents, indices[start + 1] ?? 0, indices[start + 2] ?? 0);
  }
  const seen: Map<string, number> = new Map<string, number>();
  for (const index of parents.keys()) {
    const [u = 0, v = 0]: number[] = uv.getElement(index, []);
    const key: string = [...pointAt(positions, index).map((value: number): number => Math.round(value * 50000)), Math.round(u * 4000), Math.round(v * 4000)].join();
    const twin: number | undefined = seen.get(key);
    if (twin === undefined) seen.set(key, index);
    else join(parents, index, twin);
  }
  const groups: readonly number[] = [...parents.keys()].map((index: number): number => groupOf(parents, index));
  const sizes: Map<number, number> = new Map<number, number>();
  for (const group of groups) sizes.set(group, (sizes.get(group) ?? 0) + 1);
  const skin: number | undefined = [...sizes].toSorted((a: readonly [number, number], b: readonly [number, number]): number => b[1] - a[1])[0]?.[0];
  return groups.map((group: number, index: number): FacePiece => {
    const [u = 0, v = 0]: number[] = uv.getElement(index, []);
    if (group === skin) return 'skin';
    const piece: FacePiece = pieceAt(u, v);
    return piece === 'lash' && (sizes.get(group) ?? 0) <= PIECES.tuftPoints ? 'tuft' : piece;
  });
}

interface Tuft {
  readonly root: Point;
  readonly keep: number;
}

const TUFTS: readonly Tuft[] = [
  { root: [0.0209, 1.3831, 0.0538], keep: 0.5 },
  { root: [0.0314, 1.3884, 0.0536], keep: 0.4 },
  { root: [0.0416, 1.3891, 0.0509], keep: 0.4 },
];
const TUFT_REACH: number = 0.0056;

interface TuftHold {
  readonly root: number;
  readonly keep: number;
}

function tuftReach([x, y]: Point, { root }: Tuft): number {
  return Math.hypot(Math.abs(x) - root[0], y - root[1]);
}

function tuftAt(point: Point): Tuft | undefined {
  return TUFTS.find((tuft: Tuft): boolean => tuftReach(point, tuft) < TUFT_REACH);
}

export function tuftHolds(points: readonly Point[], pieces: readonly FacePiece[]): ReadonlyMap<number, TuftHold> {
  const holds: Map<number, TuftHold> = new Map<number, TuftHold>();
  for (const tuft of TUFTS) {
    for (const side of [-1, 1]) {
      const own: readonly number[] = [...points.keys()].filter((index: number): boolean => {
        const point: Point = points[index] ?? [0, 0, 0];
        return pieces[index] === 'tuft' && Math.sign(point[0]) === side && tuftAt(point) === tuft;
      });
      const [root]: readonly number[] = own.toSorted((a: number, b: number): number => tuftReach(points[a] ?? [0, 0, 0], tuft) - tuftReach(points[b] ?? [0, 0, 0], tuft));
      if (root !== undefined) for (const index of own) holds.set(index, { root, keep: tuft.keep });
    }
  }
  return holds;
}

export function tuftOffset(point: Point): Point {
  const [x, y, z]: Point = point;
  const across: number = Math.abs(x);
  const tuft: Tuft | undefined = tuftAt(point);
  if (tuft === undefined) return [0, 0, 0];
  const share: number = tuft.keep - 1;
  return [Math.sign(x) * (across - tuft.root[0]) * share, (y - tuft.root[1]) * share, (z - tuft.root[2]) * share];
}

export function followFace(at: Point, delta: Point): Point {
  const target: Point = [at[0] + delta[0], at[1] + delta[1], at[2] + delta[2]];
  const base: Point = faceOffset(at);
  const moved: Point = faceOffset(target);
  return [delta[0] + moved[0] - base[0], delta[1] + moved[1] - base[1], delta[2] + moved[2] - base[2]];
}

export function sculptMageFace(document: Document): void {
  for (const texture of FACE_MATERIALS) {
    const part: Primitive = facePart(document, texture);
    if (part.getExtras()['sculpted'] === true) continue;
    const positions: Accessor = required(part.getAttribute('POSITION'));
    const normals: Accessor = required(part.getAttribute('NORMAL'));
    const pieces: readonly FacePiece[] = texture === 'head_color' ? facePieces(part) : [];
    const indices: readonly number[] = faceIndices(part);
    const before: Point[] = [];
    const after: Point[] = [];
    for (let index: number = 0; index < positions.getCount(); index += 1) {
      const at: Point = pointAt(positions, index);
      const by: Point = faceOffset(at);
      const brow: number = pieces[index] === 'brow' ? browOffset(at) : 0;
      const tuft: Point = pieces[index] === 'tuft' ? tuftOffset(at) : [0, 0, 0];
      before.push(at);
      after.push([at[0] + by[0] + tuft[0], at[1] + by[1] + brow + tuft[1], at[2] + by[2] + tuft[2] + (brow === 0 ? 0 : 0.0004)]);
    }
    const holds: ReadonlyMap<number, TuftHold> = tuftHolds(before, pieces);
    for (const target of part.listTargets()) {
      const deltas: Accessor = required(target.getAttribute('POSITION'));
      const authored: readonly Point[] = before.map((_: Point, index: number): Point => pointAt(deltas, index));
      for (const [index, at] of before.entries()) {
        const own: Point = authored[index] ?? [0, 0, 0];
        const hold: TuftHold | undefined = holds.get(index);
        const root: Point = authored[hold?.root ?? index] ?? own;
        const keep: number = hold?.keep ?? 1;
        const delta: Point = [root[0] + (own[0] - root[0]) * keep, root[1] + (own[1] - root[1]) * keep, root[2] + (own[2] - root[2]) * keep];
        if (Math.hypot(...delta) > 0) deltas.setElement(index, [...followFace(at, delta)]);
      }
    }
    const was: readonly Point[] = weldedNormals(before, indices);
    const now: readonly Point[] = weldedNormals(after, indices);
    for (const [index, point] of after.entries()) {
      positions.setElement(index, [...point]);
      if (pieces[index] !== 'skin') continue;
      const authored: Point = pointAt(normals, index);
      const old: Point = was[index] ?? authored;
      const bent: Point = now[index] ?? authored;
      const carved: Point = unit([authored[0] + bent[0] - old[0], authored[1] + bent[1] - old[1], authored[2] + bent[2] - old[2]]);
      const dome: Point = domeNormal(point);
      const share: number = FACE_SHAPE.smoothNormals * (1 - featureShare(point));
      normals.setElement(index, [...unit([carved[0] + (dome[0] - carved[0]) * share, carved[1] + (dome[1] - carved[1]) * share, carved[2] + (dome[2] - carved[2]) * share])]);
    }
    part.setExtras({ ...part.getExtras(), sculpted: true });
  }
}
