import { Vector3 } from 'three';
import type { Soup } from './mage-cloth-shape.ts';
import { outermost, within } from './mage-cloth-shape.ts';
import { openEdges, placesOf, pointAt, type Sheet } from './mage-piping-shape.ts';

export interface MidriffRow {
  readonly height: number;
  readonly inside: number;
}

export interface MidriffPlan {
  readonly under: number;
  readonly rows: readonly MidriffRow[];
  readonly middle: number;
  readonly reach: number;
  readonly slice: number;
}

export interface Midriff {
  readonly from: readonly number[];
  readonly down: readonly number[];
  readonly positions: readonly number[];
  readonly normals: readonly number[];
  readonly indices: readonly number[];
}

export const MIDRIFF: MidriffPlan = {
  under: 1.1,
  rows: [{ height: 1.054, inside: 0.0004 }, { height: 1.038, inside: 0.0011 }, { height: 1.02, inside: 0.0011 }, { height: 1, inside: 0.0011 }],
  middle: 0.02,
  reach: 0.2,
  slice: 0.0008,
};

export function midriffOf(body: Sheet, stomach: Soup, { under, rows, middle, reach, slice }: MidriffPlan = MIDRIFF): Midriff {
  const edge: readonly (readonly [number, number])[] = openEdges(body).filter((side: readonly [number, number]): boolean => side.every((corner: number): boolean => pointAt(body.positions, corner).y < under));
  const top: number = rows[0]?.height ?? under;
  if (edge.length === 0) throw new Error(`Her skin has no open edge under ${under}`);
  if (edge.some((side: readonly [number, number]): boolean => side.some((corner: number): boolean => pointAt(body.positions, corner).y <= top))) throw new Error(`Her skin already goes on under ${top}`);
  const slices: readonly Soup[] = rows.map(({ height }: MidriffRow): Soup => within(stomach, new Vector3(-reach, height - slice, -reach), new Vector3(reach, height + slice, reach)));
  const first: number = body.positions.length / 3;
  const from: number[] = [];
  const down: number[] = [];
  const positions: number[] = [];
  const columns: Map<number, readonly number[]> = new Map<number, readonly number[]>();
  const column = (corner: number): readonly number[] => {
    const known: readonly number[] | undefined = columns.get(corner);
    if (known !== undefined) return known;
    const at: Vector3 = pointAt(body.positions, corner);
    const out: Vector3 = new Vector3(at.x, 0, at.z - middle).normalize();
    const line: readonly number[] = [corner, ...rows.map(({ height, inside }: MidriffRow, row: number): number => {
      const heart: Vector3 = new Vector3(0, height, middle);
      const far: number = outermost(slices[row] ?? stomach, heart, out, reach);
      if (far === 0) throw new Error(`No stomach at height ${height} towards ${out.x.toFixed(3)}, ${out.z.toFixed(3)}`);
      from.push(corner);
      down.push((row + 1) / rows.length);
      positions.push(...heart.addScaledVector(out, far - inside).toArray());
      return first + from.length - 1;
    })];
    columns.set(corner, line);
    return line;
  };
  const indices: number[] = edge.flatMap(([start, end]: readonly [number, number]): readonly number[] => {
    const [left, right]: readonly [readonly number[], readonly number[]] = [column(end), column(start)];
    return rows.flatMap((_: MidriffRow, row: number): readonly number[] => {
      const [a, b, c, d] = [left[row] ?? 0, right[row] ?? 0, right[row + 1] ?? 0, left[row + 1] ?? 0];
      return [a, b, c, a, c, d];
    });
  });
  const whole: readonly number[] = [...body.positions, ...positions];
  const places: readonly string[] = placesOf(positions);
  const facing: Map<string, Vector3> = new Map<string, Vector3>(places.map((place: string): readonly [string, Vector3] => [place, new Vector3()]));
  for (let slot: number = 0; slot < indices.length; slot += 3) {
    const corners: readonly number[] = indices.slice(slot, slot + 3);
    const [a, b, c]: readonly Vector3[] = corners.map((corner: number): Vector3 => pointAt(whole, corner));
    if (a === undefined || b === undefined || c === undefined) continue;
    const turn: Vector3 = b.clone().sub(a).cross(c.clone().sub(a));
    for (const corner of corners) facing.get(places[corner - first] ?? '')?.add(turn);
  }
  return { from, down, positions, normals: places.flatMap((place: string): readonly number[] => (facing.get(place) ?? new Vector3()).clone().normalize().toArray()), indices };
}
