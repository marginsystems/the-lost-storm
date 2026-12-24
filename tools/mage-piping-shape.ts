import { Vector3 } from 'three';

export interface Sheet {
  readonly positions: readonly number[];
  readonly indices: readonly number[];
}

export interface Cloth extends Sheet {
  readonly normals: readonly number[];
}

export interface PipingPlan {
  readonly half: number;
  readonly out: number;
  readonly keep: (at: Vector3) => boolean;
  readonly axis?: Vector3;
}

export interface Piping {
  readonly from: readonly number[];
  readonly positions: readonly number[];
  readonly normals: readonly number[];
  readonly indices: readonly number[];
}

interface Row {
  readonly rise: number;
  readonly out: number;
  readonly lean: number;
}

const WELD: number = 1e5;
const UP: Vector3 = new Vector3(0, 1, 0);
const ROWS: readonly Row[] = [
  { rise: -1, out: 0.15, lean: -1 },
  { rise: -0.55, out: 1, lean: -0.25 },
  { rise: 0.55, out: 1, lean: 0.25 },
  { rise: 1, out: 0.15, lean: 1 },
];

export function pointAt(values: readonly number[], index: number): Vector3 {
  return new Vector3(values[index * 3] ?? 0, values[index * 3 + 1] ?? 0, values[index * 3 + 2] ?? 0);
}

function placeOf(at: Vector3): string {
  return at.toArray().map((value: number): number => Math.round(value * WELD)).join();
}

export function placesOf(positions: readonly number[]): readonly string[] {
  return Array.from({ length: positions.length / 3 }, (_: unknown, index: number): string => placeOf(pointAt(positions, index)));
}

export function openEdges({ positions, indices }: Sheet): readonly (readonly [number, number])[] {
  const places: readonly string[] = placesOf(positions);
  const seen: Map<string, readonly [number, number] | null> = new Map<string, readonly [number, number] | null>();
  for (let at: number = 0; at < indices.length; at += 3) {
    for (let side: number = 0; side < 3; side += 1) {
      const from: number = indices[at + side] ?? 0;
      const to: number = indices[at + ((side + 1) % 3)] ?? 0;
      if (places[from] === places[to]) continue;
      const key: string = [places[from] ?? '', places[to] ?? ''].toSorted().join('|');
      seen.set(key, seen.has(key) ? null : [from, to]);
    }
  }
  return [...seen.values()].filter((edge: readonly [number, number] | null): edge is readonly [number, number] => edge !== null);
}

export function pipingAlong(cloth: Cloth, { half, out, keep, axis = UP }: PipingPlan): Piping {
  const facing: Map<string, Vector3> = new Map<string, Vector3>();
  for (let index: number = 0; index < cloth.positions.length / 3; index += 1) {
    const place: string = placeOf(pointAt(cloth.positions, index));
    facing.set(place, (facing.get(place) ?? new Vector3()).add(pointAt(cloth.normals, index).projectOnPlane(axis)));
  }
  const from: number[] = [];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const columns: Map<number, number> = new Map<number, number>();
  const outward = (index: number): Vector3 => (facing.get(placeOf(pointAt(cloth.positions, index))) ?? new Vector3()).clone().normalize();
  const column = (index: number): number => {
    const known: number | undefined = columns.get(index);
    if (known !== undefined) return known;
    const first: number = positions.length / 3;
    columns.set(index, first);
    const at: Vector3 = pointAt(cloth.positions, index);
    const away: Vector3 = outward(index);
    for (const row of ROWS) {
      from.push(index);
      positions.push(...at.clone().addScaledVector(away, row.out * out).addScaledVector(axis, row.rise * half).toArray());
      normals.push(...away.clone().addScaledVector(axis, row.lean).normalize().toArray());
    }
    return first;
  };
  for (const [start, end] of openEdges(cloth)) {
    const a: Vector3 = pointAt(cloth.positions, start);
    const b: Vector3 = pointAt(cloth.positions, end);
    if (!keep(a) || !keep(b)) continue;
    const seenFromOutside: boolean = b.clone().sub(a).cross(axis).dot(outward(start)) > 0;
    const left: number = column(seenFromOutside ? start : end);
    const right: number = column(seenFromOutside ? end : start);
    for (let row: number = 0; row + 1 < ROWS.length; row += 1) indices.push(left + row, right + row, right + row + 1, left + row, right + row + 1, left + row + 1);
  }
  return { from, positions, normals, indices };
}
