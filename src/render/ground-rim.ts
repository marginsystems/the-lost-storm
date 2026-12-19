import { Vector3 } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { wallEdges } from '../../sim/nav/layout.ts';
import type { WallEdge } from '../../sim/nav/layout.ts';
import { createRng } from '../../sim/rng.ts';
import type { Rng } from '../../sim/rng.ts';
import type { Batch } from './ground.ts';

const RIM = {
  seed: 7349,
  span: 1.18,
  seam: 0.17,
  depth: 0.44,
  sink: 0.12,
  height: 0.65,
  variation: 0.58,
  nearScale: 0.68,
  foot: 0.19,
  side: 0.7,
  crown: 1.15,
  minimumWidth: 0.66,
  cut: 0.31,
  slope: 0.22,
  taper: 0.24,
} as const;

function face(batch: Batch, a: Vector3, b: Vector3, c: Vector3, d: Vector3 | null): void {
  const normal: Vector3 = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
  const start: number = batch.positions.length / 3;
  const cap: boolean = d === null;
  for (const p of [a, b, c, d]) {
    if (p === null) continue;
    const shade: number = cap ? RIM.crown : p === a || p === d ? RIM.foot : RIM.side;
    batch.positions.push(p.x, p.y, p.z);
    batch.normals.push(normal.x, normal.y, normal.z);
    batch.colors.push(shade, shade, shade, 1);
    if (cap) batch.uvs.push(p.x, p.z);
    else batch.uvs.push(p.x * normal.z - p.z * normal.x, p.y);
  }
  batch.indices.push(start, start + 1, start + 2);
  if (!cap) batch.indices.push(start, start + 2, start + 3);
}

function stone(batch: Batch, zone: ZoneDef, edge: WallEdge, rng: Rng, left: number, right: number): void {
  const dx: number = edge.side === 'east' ? 1 : edge.side === 'west' ? -1 : 0;
  const dz: number = edge.side === 'south' ? 1 : edge.side === 'north' ? -1 : 0;
  const depth: number = RIM.depth * zone.cellSize * rng.range(RIM.minimumWidth, 1);
  const height: number = (RIM.height + RIM.variation * rng.next()) * (edge.tall ? 1 : RIM.nearScale);
  const slope: number = rng.range(-RIM.slope, RIM.slope);
  const point = (u: number, v: number, y: number): Vector3 => {
    const along: number = left + (right - left) * u;
    return new Vector3(edge.x + dz * along + dx * v * depth, zone.floorHeight + y, edge.z - dx * along + dz * v * depth);
  };
  const peak: Vector3 = point(0.5, 0.5, height);
  const cut = (): number => rng.range(0, RIM.cut);
  const outline: readonly [number, number][] = [[cut(), 0], [1 - cut(), 0], [1, 0.5], [1 - cut(), 1], [cut(), 1], [0, 0.5]];
  const foot: Vector3[] = [];
  const top: Vector3[] = [];
  for (const [u, v] of outline) {
    foot.push(point(u, v, -RIM.sink));
    top.push(point(u, v, height * (1 + slope * (u - 0.5) - cut())).lerp(peak, rng.range(0, RIM.taper)));
  }
  for (const [i, a] of foot.entries()) {
    const next: number = (i + 1) % foot.length;
    const b: Vector3 | undefined = top[i];
    const c: Vector3 | undefined = top[next];
    const d: Vector3 | undefined = foot[next];
    if (b === undefined || c === undefined || d === undefined) continue;
    face(batch, a, b, c, d);
    face(batch, peak, c, b, null);
  }
}

export function buildRim(zone: ZoneDef, batch: Batch): void {
  const rng: Rng = createRng(RIM.seed);
  const count: number = Math.max(1, Math.round(zone.cellSize / RIM.span));
  const step: number = zone.cellSize / count;
  const half: number = zone.cellSize / 2;
  for (const edge of wallEdges(zone)) {
    let left: number = -half;
    for (let i: number = 1; i <= count; i += 1) {
      const right: number = i === count ? half : step * (i + rng.range(-RIM.seam, RIM.seam)) - half;
      stone(batch, zone, edge, rng, left, right);
      left = right;
    }
  }
}
