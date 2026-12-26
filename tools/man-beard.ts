import type { Primitive } from '@gltf-transform/core';
import { Ray, Vector3 } from 'three';
import { Groom, type HairVertex } from './man-hair-groom.ts';

type Profile = readonly (readonly [number, number])[];
type Projection = (yaw: number, pitch: number) => Vector3;

interface Growth {
  readonly chin: number;
  readonly fall: number;
  readonly cheek: number;
  readonly lip: number;
  readonly trim: number;
}

export const BEARDS: Readonly<Record<string, Growth>> = {
  Beard_Stubble: { chin: 1.5, fall: 0.5, cheek: 1.1, lip: 1.2, trim: 1.5 },
  Beard_Short: { chin: 7, fall: 4, cheek: 3.7, lip: 4, trim: 0.5 },
  Hair_Beard: { chin: 15, fall: 17, cheek: 7.5, lip: 6.5, trim: -1 },
};

const JAW = {
  centre: new Vector3(0, 1665, -10),
  degrees: Math.PI / 180,
  upper: [[0, 26.8], [4, 27.2], [8, 30.5], [12, 31], [16, 30], [20, 26], [24, 22], [30, 21], [42, 17.5], [54, 12], [60, 10], [64, 3], [68, -12], [72, -23], [77, -21], [78, -7]],
  lower: [[0, 57], [25, 56], [40, 55], [53, 51], [62, 46], [69, 39], [74, 32], [78, 20]],
  lip: [[0, 13.8], [4, 12.2], [9, 12.6], [14, 14.6], [19, 18.5], [25, 24.3]],
  ends: [[0, 18.1], [4, 18.2], [10, 18.9], [14, 20.8], [18, 24], [22, 29], [25, 30]],
  spread: 78,
  lipSpread: 25,
} as const;

function profile(curve: Profile, angle: number): number {
  let [a, y] = curve[0] ?? [0, 0];
  for (const [b, z] of curve) {
    if (angle <= b) return b === a ? z : y + (z - y) * ((angle - a) / (b - a));
    a = b;
    y = z;
  }
  return y;
}

function ramp(n: number): number {
  const t: number = Math.max(0, Math.min(1, n));
  return t * t * (3 - 2 * t);
}

export function jawSurface(head: Primitive): Projection {
  const position = head.getAttribute('POSITION');
  const indices = head.getIndices();
  if (position === null || indices === null) throw new Error('Expected an indexed face');
  const points: Vector3[] = Array.from({ length: position.getCount() }, (_: unknown, i: number): Vector3 => new Vector3().fromArray(position.getElement(i, [])).multiplyScalar(1000));
  const triangles: [Vector3, Vector3, Vector3][] = [];
  for (let i: number = 0; i < indices.getCount(); i += 3) {
    const a = points[indices.getScalar(i)];
    const b = points[indices.getScalar(i + 1)];
    const c = points[indices.getScalar(i + 2)];
    if (a === undefined || b === undefined || c === undefined) throw new Error('Bad head corner');
    if (Math.min(a.y, b.y, c.y) < 1710 && Math.max(a.z, b.z, c.z) >= -15) triangles.push([a, b, c]);
  }
  const ray = new Ray(JAW.centre);
  const hit = new Vector3();
  return (yaw: number, pitch: number): Vector3 => {
    const a: number = yaw * JAW.degrees;
    const p: number = pitch * JAW.degrees;
    ray.direction.set(Math.sin(a) * Math.cos(p), -Math.sin(p), Math.cos(a) * Math.cos(p));
    let radius: number = 0;
    for (const [a0, b0, c0] of triangles) {
      if (ray.intersectTriangle(a0, b0, c0, false, hit) !== null) radius = Math.max(radius, hit.distanceTo(JAW.centre));
    }
    if (radius === 0) throw new Error(`No jaw at ${yaw}, ${pitch}`);
    return JAW.centre.clone().addScaledVector(ray.direction, radius);
  };
}

function bristles(groom: Groom, jaw: Projection, style: Growth, lip: boolean): void {
  const edge: boolean = style.fall >= 1;
  const amount: number = edge ? (lip ? 140 : 1300) : (lip ? 810 : 6950);
  const limit: number = lip ? JAW.lipSpread : JAW.spread;
  let seed: number = lip ? 52678 : 93034;
  const draw = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i: number = 0; i < amount; i += 1) {
    const yaw: number = (2 * draw() - 1) * limit;
    const side: number = Math.abs(yaw);
    const top: number = lip ? profile(JAW.lip, side) : profile(JAW.upper, side) + style.trim;
    const bottom: number = profile(lip ? JAW.ends : JAW.lower, side);
    const pitch: number = top - 2 + draw() * (edge ? (lip ? 4 : 6) : bottom - top + 2);
    const falloff: number = ramp((pitch - top + 2) * (lip ? 0.9 : 0.23));
    if (draw() > falloff) continue;
    const at: Vector3 = jaw(yaw, pitch);
    const normal: Vector3 = at.clone().sub(JAW.centre).normalize();
    const angle: number = (lip ? -0.92 : 0.27) * Math.sign(yaw) + 0.74 * (draw() - 0.5);
    const tangent: Vector3 = new Vector3().crossVectors(normal, new Vector3(0, 1, 0)).normalize().applyAxisAngle(normal, angle);
    const down: Vector3 = normal.clone().cross(tangent);
    const root: Vector3 = at.clone().addScaledVector(normal, 0.22);
    const length: number = (edge ? 1.4 : 0.78) + 1.35 * draw();
    const radius: number = (edge ? 0.19 : 0.14) + draw() * 0.2;
    const tip: Vector3 = root.clone().addScaledVector(down, length).addScaledVector(normal, 0.32 + draw() * 0.58);
    const shade: number = 0.59 + 0.38 * draw();
    const offset: number = groom.vertices.length;
    const u: number = 0.73 + 0.24 * draw();
    const v: number = 0.08 + 0.84 * draw();
    groom.vertices.push(
      { point: root.clone().addScaledVector(tangent, -radius), normal, shade, u, v },
      { point: root.clone().addScaledVector(tangent, radius), normal, shade, u: u + 0.002, v },
      { point: tip, normal, shade, u: u + 0.001, v: v + 0.006 },
    );
    groom.corners.push(offset, offset + 1, offset + 2);
  }
}

function patch(groom: Groom, jaw: Projection, style: Growth, lip: boolean): void {
  const limit: number = lip ? JAW.lipSpread : JAW.spread;
  bristles(groom, jaw, style, lip);
  if (style.fall < 1) return;
  const columns: number = lip ? 52 : 120;
  const rows: number = lip ? 10 : 28;
  const base: number = groom.vertices.length;
  const where = (yaw: number, t: number): HairVertex => {
    const side: number = Math.abs(yaw);
    const centre: number = 1 - ramp(side / 63);
    const top: number = lip ? profile(JAW.lip, side) : profile(JAW.upper, side) + style.trim;
    const bottom: number = profile(lip ? JAW.ends : JAW.lower, side);
    const pitch: number = top + (bottom - top) * t + (lip ? 0.18 : 0.54) * Math.sin(4.8 * yaw + 1.8 * t) * (1 - t);
    const at: Vector3 = jaw(yaw, pitch);
    const radial: Vector3 = at.clone().sub(JAW.centre).normalize();
    const blend: number = ramp(Math.min(t * (lip ? 4 : 6), (1 - t) * (lip ? 3 : 4), (limit - side) / (lip ? 4 : 6)));
    const strand: number = Math.cos(1.25 * yaw + Math.sin(t * 5 - yaw / 8)) + 0.6 * Math.sin(2.45 * yaw + t * 4);
    const depth: number = lip ? style.lip : style.cheek + (style.chin - style.cheek) * centre;
    const thick: number = blend * depth * (1 + 0.085 * strand);
    const point: Vector3 = at.addScaledVector(radial, thick - (1 - blend) * 1.25);
    if (!lip) point.y -= style.fall * blend * (0.22 + 0.78 * centre) * ramp((t - 0.07) / 0.53);
    const shade: number = (0.7 + 0.105 * strand) * (0.85 + 0.15 * blend) * (1 - 0.35 * t * t);
    return { point, normal: radial, shade, u: 0.85 - yaw * 0.00165, v: (lip ? 0.05 : 0.31) + t * (lip ? 0.15 : 0.63) };
  };
  groom.grid(columns, rows, (s: number, t: number): HairVertex => where((1 - 2 * s) * limit, t));
  const pointAt = (i: number, j: number): Vector3 => {
    const p: HairVertex | undefined = groom.vertices[base + Math.min(rows, Math.max(j, 0)) * (columns + 1) + Math.min(columns, Math.max(i, 0))];
    if (p === undefined) throw new Error('Missing beard sample');
    return p.point;
  };
  for (let j: number = 0; j <= rows; j += 1) {
    for (let i: number = 0; i <= columns; i += 1) {
      const across = pointAt(i + 1, j).clone().sub(pointAt(i - 1, j));
      const along = pointAt(i, j + 1).clone().sub(pointAt(i, j - 1));
      const vertex = groom.vertices[base + j * (columns + 1) + i];
      vertex?.normal.lerp(across.cross(along).normalize(), 0.73).normalize();
    }
  }
  const locks: number = lip ? 17 : 61;
  for (let i: number = 0; i < locks; i += 1) {
    const yaw: number = limit * ((2 * i + 1) / locks - 1);
    const wave: number = Math.sin(i * 2.257);
    const length: number = lip ? 0.88 : 0.64 + 0.17 * wave;
    const radius: number = Math.min(lip ? 1.6 : 3, style.cheek * 0.64) * (1 + 0.44 * wave);
    const guide: Vector3[] = [];
    for (let j: number = 0; j <= 5; j += 1) {
      const f: number = j / 5;
      const t: number = 0.04 + f * length;
      const drift: number = lip ? 8 * Math.sign(yaw) : -0.18 * yaw + 4 * wave;
      const a: number = Math.max(1 - limit, Math.min(limit - 1, yaw + (f - 0.5) * drift + Math.sin(f * 5 + i) * 1.1));
      const { point, normal } = where(a, t);
      guide.push(point.addScaledVector(normal, radius * (-0.42 + Math.sin(f * Math.PI * 0.85) * 0.95)));
    }
    groom.lock(guide, radius, yaw, JAW.centre);
  }
}

export function beard(jaw: Projection, style: Growth): Groom {
  const groom = new Groom();
  patch(groom, jaw, style, false);
  patch(groom, jaw, style, true);
  return groom;
}
