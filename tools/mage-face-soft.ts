import type { Accessor, Document, Primitive } from '@gltf-transform/core';
import { browLine, faceIndices, facePart, facePieces, pointAt, unit, weldedNormals, type FacePiece, type Point } from './mage-face-shape.ts';

interface Brush {
  readonly at: readonly [x: number, y: number];
  readonly size: readonly [x: number, y: number];
  readonly by: Point;
}

const PARTS: readonly string[] = ['head_color', 'eyes_color'];
const DONE: string = 'softened';

export const SOFT = {
  frontFrom: 0.015,
  frontTo: 0.038,
  middle: 0.012,
  eye: { at: [0.0366, 1.3775], wider: 0.04, taller: 0.115, inner: [0.021, 0.0125], outer: 2.1 },
  mouth: { at: [0, 1.3246], narrower: 0.09, inner: [0.014, 0.007], outer: 2.4 },
  chin: { rise: 0.0006, from: 1.322, to: 1.3, half: 0.0072 },
  jaw: { at: [0.03, 1.313], size: [0.0125, 0.0115], by: [0.0001, -0.0011, 0.0002], frontFrom: 0.008, frontTo: 0.024 },
  lip: { at: [0, 1.3264], inner: [0.0112, 0.0024], outer: 1.6, light: 0.7, turn: 25, down: 0.12 },
  brow: { inner: 1.4042, arch: 0.0036, tail: 0.0002, from: 0.0199, to: 0.0513, thin: 0.72 },
  undo: 14,
} as const;

const BRUSHES: readonly Brush[] = [
  { at: [0.036, 1.3885], size: [0.0125, 0.0055], by: [0, 0.0008, 0] },
  { at: [0.0375, 1.3665], size: [0.0115, 0.004], by: [0, -0.0009, 0] },
  { at: [0.035, 1.347], size: [0.017, 0.0105], by: [0.0006, 0, 0.0012] },
  { at: [0, 1.3478], size: [0.0062, 0.005], by: [0, 0.0007, -0.0011] },
  { at: [0.0052, 1.3462], size: [0.0036, 0.0034], by: [-0.0005, 0.0003, -0.0007] },
  { at: [0, 1.3246], size: [0.0088, 0.0018], by: [0, 0, 0.0017] },
  { at: [0.0114, 1.3242], size: [0.0048, 0.005], by: [0, 0.0015, 0] },
];

function smoothstep(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function within([across, y]: readonly [number, number], { at, inner, outer }: { readonly at: readonly [number, number]; readonly inner: readonly [number, number]; readonly outer: number }): number {
  return 1 - smoothstep(1, outer, Math.hypot((across - at[0]) / inner[0], (y - at[1]) / inner[1]));
}

function close([across, y]: readonly [number, number], { at, size }: Pick<Brush, 'at' | 'size'>): number {
  return Math.exp(-(((across - at[0]) / size[0]) ** 2) - ((y - at[1]) / size[1]) ** 2);
}

export function softOffset([x, y, z]: Point): Point {
  const { eye, mouth, chin, jaw } = SOFT;
  const side: number = Math.sign(x);
  const across: number = Math.abs(x);
  const front: number = smoothstep(SOFT.frontFrom, SOFT.frontTo, z);
  const open: number = within([across, y], eye);
  let dx: number = side * (across - eye.at[0]) * eye.wider * open * smoothstep(0, SOFT.middle, across) - x * mouth.narrower * within([across, y], mouth);
  let dy: number = (y - eye.at[1]) * eye.taller * open + chin.rise * smoothstep(chin.from, chin.to, y) * Math.exp(-((across / chin.half) ** 2));
  let dz: number = 0;
  for (const { at, size, by } of BRUSHES) {
    const near: number = close([across, y], { at, size });
    dx += side * by[0] * near;
    dy += by[1] * near;
    dz += by[2] * near;
  }
  const round: number = smoothstep(jaw.frontFrom, jaw.frontTo, z) * close([across, y], jaw);
  return [dx * front + side * jaw.by[0] * round, dy * front + jaw.by[1] * round, dz * front + jaw.by[2] * round];
}

function moved(at: Point, by: Point): Point {
  return [at[0] + by[0], at[1] + by[1], at[2] + by[2]];
}

export function softened(at: Point): Point {
  return moved(at, softOffset(at));
}

export function unsoftened(at: Point): Point {
  let was: Point = at;
  for (let turn: number = 0; turn < SOFT.undo; turn += 1) {
    const by: Point = softOffset(was);
    was = [at[0] - by[0], at[1] - by[1], at[2] - by[2]];
  }
  return was;
}

export function softBrow(across: number): number {
  const { inner, arch, tail, from, to } = SOFT.brow;
  const along: number = Math.min(1, Math.max(0, (across - from) / (to - from)));
  return inner + arch * Math.sin(Math.PI * Math.min(1, along * 0.86)) + tail * along;
}

export function softBrowOffset([x, y]: Point): number {
  const across: number = Math.abs(x);
  return softBrow(across) - browLine(across) + (y - browLine(across)) * (SOFT.brow.thin - 1);
}

export function litLip([x, y]: Point, normal: Point): Point {
  const { lip } = SOFT;
  const share: number = lip.light * within([Math.abs(x), y], lip);
  const [ax, ay, az]: Point = unit([x * lip.turn, -lip.down, 1]);
  return unit([normal[0] + (ax - normal[0]) * share, normal[1] + (ay - normal[1]) * share, normal[2] + (az - normal[2]) * share]);
}

function required(accessor: Accessor | null | undefined): Accessor {
  if (accessor === null || accessor === undefined) throw new Error('Missing face attribute');
  return accessor;
}

export function isSoft(part: Primitive): boolean {
  return part.getExtras()[DONE] === true;
}

export function softenMageFace(document: Document): void {
  for (const texture of PARTS) {
    const part: Primitive = facePart(document, texture);
    if (isSoft(part)) continue;
    const positions: Accessor = required(part.getAttribute('POSITION'));
    const normals: Accessor = required(part.getAttribute('NORMAL'));
    const pieces: readonly FacePiece[] = texture === PARTS[0] ? facePieces(part) : [];
    const indices: readonly number[] = faceIndices(part);
    const before: readonly Point[] = Array.from({ length: positions.getCount() }, (_: unknown, index: number): Point => pointAt(positions, index));
    const settled = (at: Point, index: number): Point => (pieces[index] === 'brow' ? softened(moved(at, [0, softBrowOffset(before[index] ?? at), 0])) : softened(at));
    const after: readonly Point[] = before.map(settled);
    for (const target of part.listTargets()) {
      const deltas: Accessor = required(target.getAttribute('POSITION'));
      for (const [index, at] of before.entries()) {
        const delta: Point = pointAt(deltas, index);
        if (Math.hypot(...delta) === 0) continue;
        const end: Point = settled(moved(at, delta), index);
        const start: Point = after[index] ?? at;
        deltas.setElement(index, [end[0] - start[0], end[1] - start[1], end[2] - start[2]]);
      }
    }
    const was: readonly Point[] = weldedNormals(before, indices);
    const now: readonly Point[] = weldedNormals(after, indices);
    for (const [index, point] of after.entries()) {
      positions.setElement(index, [...point]);
      if (pieces[index] !== 'skin') continue;
      const authored: Point = pointAt(normals, index);
      const [old, bent]: readonly [Point, Point] = [was[index] ?? authored, now[index] ?? authored];
      normals.setElement(index, [...litLip(before[index] ?? point, unit([authored[0] + bent[0] - old[0], authored[1] + bent[1] - old[1], authored[2] + bent[2] - old[2]]))]);
    }
    part.setExtras({ ...part.getExtras(), [DONE]: true });
  }
}
