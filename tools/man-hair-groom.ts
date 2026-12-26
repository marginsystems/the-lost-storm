import type { Accessor, Document, Primitive } from '@gltf-transform/core';
import { CatmullRomCurve3, Vector3 } from 'three';

const GROOM = {
  unit: 0.001,
  crown: new Vector3(0, 1724, -8),
  thin: 2.5,
  rows: 20,
  narrowRows: 18,
  tipWidth: 0.035,
  margin: 0.715,
  lightness: 0.93,
} as const;

export interface HairVertex {
  readonly point: Vector3;
  readonly normal: Vector3;
  readonly u: number;
  readonly v: number;
  readonly shade: number;
}

export class Groom {
  readonly vertices: HairVertex[] = [];
  readonly corners: number[] = [];

  grid(across: number, along: number, sample: (s: number, t: number) => HairVertex): void {
    for (let j: number = 0; j <= along; j += 1) {
      for (let i: number = 0; i <= across; i += 1) {
        const k: number = this.vertices.length;
        this.vertices.push(sample(i / across, j / along));
        if (j > 0 && i > 0) {
          const start: number = k - across - 2;
          this.corners.push(start, start + 1, k - 1, k - 1, start + 1, k);
        }
      }
    }
  }

  lock(guide: Vector3[], radius: number, seed: number, centre: Vector3 = GROOM.crown): void {
    const path = new CatmullRomCurve3(guide);
    const fine: boolean = radius < GROOM.thin;
    const full: boolean = radius >= 4.5;
    const offset: number = GROOM.margin + 0.051 + 0.154 * (0.5 + 0.5 * Math.cos(seed * 2.45));
    const first: number = 0.03 + 0.36 * (1 + Math.cos(seed * 6.61));
    const travel: number = Math.min(0.98 - first, path.getLength() * 0.002);
    const light: number = GROOM.lightness + 0.07 * Math.sin(seed * 4);
    this.grid(full ? 8 : fine ? 2 : 4, fine ? GROOM.narrowRows : GROOM.rows, (s: number, t: number): HairVertex => {
      const wave: number = Math.sin(t * Math.PI);
      const span: number = Math.max(GROOM.tipWidth, wave ** 0.61 * (1.36 - 0.73 * t));
      const p: Vector3 = path.getPoint(t);
      const forward: Vector3 = path.getTangent(t);
      const across: Vector3 = forward.clone().cross(p.clone().sub(centre)).normalize();
      const outward: Vector3 = across.clone().cross(forward).normalize();
      const phase: number = (2 * s - 1) * Math.PI;
      const u: number = full ? Math.sin(phase) : 2 * s - 1;
      const depth: number = full ? 0.64 * Math.cos(phase) - 0.39 : 0.25 - 0.66 * u * u;
      const point: Vector3 = p.addScaledVector(across, radius * span * u).addScaledVector(outward, radius * span * depth);
      const normal: Vector3 = outward.multiplyScalar(full ? Math.cos(phase) : 1).addScaledVector(across, 0.63 * u).normalize();
      const shade: number = light * (0.55 + 0.45 * (1 - u * u)) * (0.66 + 0.34 * wave);
      return { point, normal, shade, u: offset + radius * 0.002 * (full ? phase * 0.8 : u), v: first + t * travel };
    });
  }
}

function attribute(part: Primitive, name: string): Accessor {
  const found: Accessor | null = part.getAttribute(name);
  if (found === null) throw new Error(`Missing hair ${name}`);
  return found;
}

export function installGroom(document: Document, part: Primitive, groom: Groom, append: boolean): void {
  const position: Accessor = attribute(part, 'POSITION');
  const old: number = append ? position.getCount() : 0;
  const count: number = old + groom.vertices.length;
  const indices: Accessor | null = part.getIndices();
  if (indices === null || count > 65535) throw new Error('Expected indexed hair with 16-bit corners');
  const joint: Accessor = attribute(part, 'JOINTS_0');
  const weights: Accessor = attribute(part, 'WEIGHTS_0');
  const bones: number[] = joint.getElement(0, []);
  const influence: number[] = weights.getElement(0, []);
  const corners: number[] = Array.from({ length: append ? indices.getCount() : 0 }, (_: unknown, i: number): number => indices.getScalar(i));
  for (const corner of groom.corners) corners.push(old + corner);
  const buffer = position.getBuffer();
  part.setIndices(document.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Uint16Array(corners)));
  const add = (key: string, type: 'VEC2' | 'VEC3' | 'VEC4', value: (vertex: HairVertex) => number[]): void => {
    const previous: Accessor | null = part.getAttribute(key);
    const next = document.createAccessor().setBuffer(buffer).setType(type);
    const length: number = count * next.getElementSize();
    next.setArray(key === 'JOINTS_0' ? new Uint16Array(length) : new Float32Array(length));
    for (let i: number = 0; i < old; i += 1) next.setElement(i, previous?.getElement(i, []) ?? [1, 1, 1]);
    for (const [i, vertex] of groom.vertices.entries()) next.setElement(old + i, value(vertex));
    part.setAttribute(key, next);
  };
  add('POSITION', 'VEC3', (v: HairVertex): number[] => v.point.clone().multiplyScalar(GROOM.unit).toArray());
  add('NORMAL', 'VEC3', (v: HairVertex): number[] => v.normal.toArray());
  add('COLOR_0', 'VEC3', (v: HairVertex): number[] => [v.shade, v.shade * 0.97, v.shade * 0.94]);
  add('TEXCOORD_0', 'VEC2', (v: HairVertex): number[] => [v.u, v.v]);
  add('JOINTS_0', 'VEC4', (): number[] => bones);
  add('WEIGHTS_0', 'VEC4', (): number[] => influence);
}
