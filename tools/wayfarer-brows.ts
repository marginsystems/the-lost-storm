import type { Accessor, Primitive } from '@gltf-transform/core';
import { noise } from './mage-face-paint.ts';
import { faceIndices, weldedNormals } from './mage-face-shape.ts';
import { blank, required } from './mage-worn-parts.ts';
import { bell, ease, type Point } from './wayfarer-sculpt.ts';

const BROW = {
  from: 8.5, to: 59.7, rise: 7.35, dip: 4.45, centre: 1708.7,
  thick: 5.56, margin: 1.14, depth: 3.9,
  rows: 8, steps: 38, hairs: 54, segments: 4,
  lashV: 0.8, trim: 25, mm: 1000,
} as const;

interface Vertex {
  readonly position: Point;
  readonly u: number;
  readonly v: number;
}

function strand(x: number, side: number, offset: number, lift: number): Vertex {
  const t: number = (x - BROW.from) / (BROW.to - BROW.from);
  const root: number = 0.51 + 0.49 * Math.sqrt(ease(-0.024, 0.093, t));
  const tail: number = 1 - ease(0.79, 1.04, t) * 0.71;
  const arch: number = BROW.centre + (BROW.rise + side * 0.28) * ease(-0.19, 0.93, t) - BROW.dip * ease(0.85, 1.035, t);
  const thick: number = (BROW.thick + BROW.margin * Math.sin(t * Math.PI * 1.3)) * root * tail;
  const v: number = Math.min(0.78, Math.max(0.01, 0.39 - 0.33 * offset));
  const depth: number = 95.3 - x * 0.119 - 0.0024 * x ** 2 - 0.0095 * Math.max(x - 31, 0) ** 2 - 0.092 * Math.max(x - 51, 0) ** 2;
  const ridge: number = bell(x - 37, 15) * ease(0.62, -0.72, offset);
  const z: number = depth + 2.1 * ridge - BROW.depth * (1 - root * (1 - Math.min(1, offset ** 2) * 0.84)) + lift;
  const y: number = arch + offset * thick + (noise(x * 0.56, v * 3) - 0.5) * 0.68;
  return { position: [side * x / BROW.mm, y / BROW.mm, z / BROW.mm], u: Math.max(0.01, Math.min(0.99, t)), v };
}

function groom(side: number, points: Vertex[], indices: number[]): void {
  function strip(length: number, rows: number, point: (t: number, v: number) => Vertex): void {
    for (let i: number = 0; i <= length; i += 1) {
      for (let j: number = 0; j <= rows; j += 1) {
        const b: number = points.length;
        const a: number = b - rows - 1;
        points.push(point(i / length, 2 * j / rows - 1));
        if (i === 0 || j === 0) continue;
        if (side > 0) indices.push(a - 1, b - 1, a, b - 1, b, a);
        else indices.push(a - 1, a, b - 1, b - 1, a, b);
      }
    }
  }
  strip(BROW.steps, BROW.rows, (t: number, v: number): Vertex => {
    const x: number = BROW.from + (BROW.to - BROW.from) * t + 1.8 * v * (1 - 1.7 * t);
    return strand(x, side, v, 0);
  });
  for (let i: number = 0; i < BROW.hairs; i += 1) {
    const random = (seed: number): number => noise(i * 3.31, seed + side);
    const u: number = ((i + random(3)) / BROW.hairs) ** 1.42;
    const x: number = BROW.from + u * (BROW.to - BROW.from - 8);
    const run: number = 2 + 6 * ease(0, 0.36, u) + 2.2 * random(8);
    const begin: number = 0.62 * random(18) - 0.17;
    const end: number = 0.95 + random(12) * 0.34;
    strip(BROW.segments, 1, (t: number, v: number): Vertex => {
      const offset: number = begin + (end - begin) * (1 - (1 - t) ** 1.6) + v * (0.153 - 0.149 * t);
      return strand(x + run * t, side, offset, 0.17 + 1.16 * t);
    });
  }
}

export function shapeBrows(part: Primitive): void {
  const uv: Accessor = required(part.getAttribute('TEXCOORD_0'), 'brow atlas');
  const position: Accessor = required(part.getAttribute('POSITION'), 'strands');
  const keep: number[] = [];
  const points: Vertex[] = [];
  const indices: number[] = [];
  const remap: Map<number, number> = new Map();
  const lash = (index: number): boolean => {
    const [, v = 0]: number[] = uv.getElement(index, []);
    const [, , z = 0]: number[] = position.getElement(index, []);
    return v >= BROW.lashV && z * BROW.mm > BROW.trim;
  };
  const source: readonly number[] = faceIndices(part);
  if (source.length % 3 !== 0) throw new Error('Expected whole source triangles');
  for (let start = 0; start < source.length; start += 3) {
    const triangle: number[] = source.slice(start, start + 3);
    if (!triangle.every(lash)) continue;
    for (const index of triangle) {
      if (!remap.has(index)) {
        const [u = 0, v = 0]: number[] = uv.getElement(index, []);
        const [x = 0, y = 0, z = 0]: number[] = position.getElement(index, []);
        remap.set(index, points.length);
        keep.push(index);
        points.push({ position: [x, y, z], u, v });
      }
      indices.push(required(remap.get(index), 'lash corner'));
    }
  }
  if (indices.length === 0) throw new Error('Expected whole lash triangles');
  for (const side of [-1, 1]) groom(side, points, indices);
  const normals: readonly Point[] = weldedNormals(points.map((vertex: Vertex): Point => vertex.position), indices);
  for (const semantic of part.listSemantics()) {
    const data: Accessor = required(part.getAttribute(semantic), semantic);
    const first: number[] = data.getElement(0, []);
    const previous: number[][] = keep.map((index: number): number[] => data.getElement(index, []));
    data.setArray(blank(data.getArray(), data.getElementSize() * points.length));
    for (const [index, vertex] of points.entries()) {
      const element: number[] = previous[index] ?? (semantic === 'POSITION' ? [...vertex.position]
        : semantic === 'NORMAL' ? [...required(normals[index], 'strand normal')]
          : semantic === 'TEXCOORD_0' ? [vertex.u, vertex.v] : first);
      data.setElement(index, element);
    }
  }
  required(part.getIndices(), 'lashes').setArray(Uint16Array.from(indices));
}
