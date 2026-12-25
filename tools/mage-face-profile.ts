import type { Accessor, Document, Mesh, Primitive } from '@gltf-transform/core';
import { smoothstep } from './mage-face-paint.ts';
import { faceIndices, facePart, facePieces, pointAt, unit, weldedNormals, type Point } from './mage-face-shape.ts';
import { unsoftened } from './mage-face-soft.ts';

const PROFILE = {
  marked: 'portrait',
  undo: 14,
  strength: 0.15,
  eye: { middle: 0.0366, height: 1.3775, tilt: 0.093, narrow: 0.045, lower: 0.177 },
  mouth: { widen: 0.21, lift: 0.00095, full: 0.00077 },
  fringe: { rise: 0.0036, sweep: 0.001, clear: 0.0012 },
  eyeUv: { left: 0.261, right: 0.739, y: 0.545, width: 0.219, height: 0.34 },
} as const;

export function eyePoint(u: number, v: number): readonly [number, number] {
  const { left, right, y, width, height } = PROFILE.eyeUv;
  return [(u - (u < 0.5 ? left : right)) / width, (v - y) / height];
}

function offset([x, y, z]: Point): Point {
  const { eye, mouth } = PROFILE;
  const front: number = PROFILE.strength * smoothstep(0.009, 0.036, z);
  const across: number = Math.abs(x);
  const side: number = Math.sign(x);
  const near = (cx: number, cy: number, rx: number, ry: number): number => Math.exp(-(((across - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
  const socket: number = smoothstep(0.005, 0.016, across) * smoothstep(0.068, 0.054, across) * smoothstep(0.03, 0.014, Math.abs(y - eye.height));
  const lips: number = smoothstep(0.03, 0.013, across) * smoothstep(0.016, 0.006, Math.abs(y - 1.3246));
  const chin: number = smoothstep(1.327, 1.303, y);
  const ridge: number = near(0.035, 1.407, 0.022, 0.009);
  const cheek: number = near(0.046, 1.355, 0.014, 0.01);
  const dx: number = -side * (across - eye.middle) * eye.narrow * socket + x * mouth.widen * lips + x * chin * 0.094 + side * cheek * 0.00075;
  const lid: number = (across - eye.middle) * eye.tilt - (y - eye.height) * eye.lower;
  const arch: number = ridge * (-0.00185 + (across - eye.middle) * 0.077) + 0.001 * near(0.043, 1.406, 0.008, 0.005);
  const smile: number = mouth.lift * (x < 0 ? 1 : -0.34) * near(0.011, 1.325, 0.006, 0.007);
  const jaw: number = chin * (0.0013 * near(0, 1.295, 0.009, 0.012) - 0.0019 * near(0.02, 1.306, 0.016, 0.012));
  const dz: number = mouth.full * near(0, 1.321, 0.009, 0.0024) + cheek * 0.0014 - 0.001 * near(0.039, 1.336, 0.015, 0.009);
  return [dx * front, (lid * socket + arch + smile + jaw) * front, dz * front];
}

export function portrait(point: Point): Point {
  const by: Point = offset(point);
  return [point[0] + by[0], point[1] + by[1], point[2] + by[2]];
}

export function paintPosition(point: Point): Point {
  let before: Point = point;
  for (let pass: number = 0; pass < PROFILE.undo; pass += 1) {
    const by: Point = offset(before);
    before = [point[0] - by[0], point[1] - by[1], point[2] - by[2]];
  }
  return unsoftened(before);
}

export function sweepFringe([x, y, z]: Point): Point {
  const { rise, sweep, clear } = PROFILE.fringe;
  const fringe: number = smoothstep(0.035, 0.053, z) * smoothstep(1.435, 1.385, y) * smoothstep(1.34, 1.379, y) * smoothstep(0.071, 0.044, Math.abs(x));
  return [x + x * sweep * fringe / 0.045, y + rise * fringe * (x < 0 ? 1 : 0.79), z + clear * fringe];
}

function attribute(part: Primitive, name: string): Accessor {
  const data: Accessor | null = part.getAttribute(name);
  if (data === null) throw new Error(`Portrait requires ${name}`);
  return data;
}

function contour(part: Primitive, layer: 'skin' | 'eyes' | 'hair'): void {
  if (part.getExtras()[PROFILE.marked] === true) return;
  const positions: Accessor = attribute(part, 'POSITION');
  const normals: Accessor = attribute(part, 'NORMAL');
  const uv: Accessor = attribute(part, 'TEXCOORD_0');
  const pieces = layer === 'skin' ? facePieces(part) : [];
  const form = layer === 'hair' ? sweepFringe : portrait;
  const before: Point[] = Array.from({ length: positions.getCount() }, (_: unknown, index: number): Point => pointAt(positions, index));
  const after: Point[] = before.map(form);
  for (const target of part.listTargets()) {
    const delta: Accessor | null = target.getAttribute('POSITION');
    if (delta === null) continue;
    for (const [index, at] of before.entries()) {
      const [dx, dy, dz]: Point = pointAt(delta, index);
      if (dx === 0 && dy === 0 && dz === 0) continue;
      const end: Point = form([at[0] + dx, at[1] + dy, at[2] + dz]);
      const start: Point = after[index] ?? at;
      delta.setElement(index, [end[0] - start[0], end[1] - start[1], end[2] - start[2]]);
    }
  }
  const indices: readonly number[] = faceIndices(part);
  const was: readonly Point[] = weldedNormals(before, indices);
  const now: readonly Point[] = weldedNormals(after, indices);
  for (const [index, at] of after.entries()) {
    positions.setElement(index, [...at]);
    if (layer === 'eyes') {
      const [u = 0, v = 0]: number[] = uv.getElement(index, []);
      const [ex, ey] = eyePoint(u, v);
      normals.setElement(index, [...unit([ex * 0.58, -ey * 0.58, 1])]);
    } else if (pieces[index] === 'skin' || layer === 'hair') {
      const normal: Point = pointAt(normals, index);
      const old: Point = was[index] ?? normal;
      const bent: Point = now[index] ?? normal;
      normals.setElement(index, [...unit([normal[0] + bent[0] - old[0], normal[1] + bent[1] - old[1], normal[2] + bent[2] - old[2]])]);
    }
  }
  part.setExtras({ ...part.getExtras(), [PROFILE.marked]: true });
}

export function sculptPortrait(document: Document): void {
  contour(facePart(document, 'head_color'), 'skin');
  contour(facePart(document, 'eyes_color'), 'eyes');
  const meshes: readonly Mesh[] = document.getRoot().listMeshes();
  const crown: Mesh | undefined = meshes.find((mesh: Mesh): boolean => mesh.getName() === 'hair_crown');
  if (crown?.listPrimitives().every((part: Primitive): boolean => part.getExtras()[PROFILE.marked] === true) === true) return;
  for (const mesh of meshes) {
    if (mesh.getName() === 'hair_crown' || mesh.getName() === 'hair_hood') {
      for (const part of mesh.listPrimitives()) contour(part, 'hair');
    }
  }
}
