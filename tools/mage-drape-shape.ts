import { Vector3 } from 'three';
import type { Shares } from './mage-drape-rig.ts';

export const DRAPE_SHAPE = {
  step: 1e-3,
  thickness: 0.004,
  bindStep: 0.007,
  bindLift: 0.0016,
  girthStep: 5,
  girthRow: 0.018,
  girthReach: 0.26,
  centre: -0.006,
  smoothing: 2,
} as const;

export interface ClothPoint {
  readonly at: Vector3;
  readonly degrees: number;
}

export type Surface = (across: number, down: number) => ClothPoint;

export interface ClothPart {
  readonly material: string;
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly indices: number[];
  readonly degrees: number[];
}

export interface Soup {
  readonly corners: Float64Array;
}

export interface WornPoint {
  readonly at: Vector3;
  readonly shares: Shares;
}

export interface GirthPlan {
  readonly top: number;
  readonly floor: number;
  readonly hanging: number;
  readonly bridge: number;
}

export type Girth = (degrees: number, height: number) => number;

export function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function smooth(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function outermost(soup: Soup, from: Vector3, towards: Vector3, limit: number): number {
  const { corners } = soup;
  let furthest: number = 0;
  for (let at: number = 0; at < corners.length; at += 9) {
    const ax: number = corners[at] ?? 0;
    const ay: number = corners[at + 1] ?? 0;
    const az: number = corners[at + 2] ?? 0;
    const e1x: number = (corners[at + 3] ?? 0) - ax;
    const e1y: number = (corners[at + 4] ?? 0) - ay;
    const e1z: number = (corners[at + 5] ?? 0) - az;
    const e2x: number = (corners[at + 6] ?? 0) - ax;
    const e2y: number = (corners[at + 7] ?? 0) - ay;
    const e2z: number = (corners[at + 8] ?? 0) - az;
    const px: number = towards.y * e2z - towards.z * e2y;
    const py: number = towards.z * e2x - towards.x * e2z;
    const pz: number = towards.x * e2y - towards.y * e2x;
    const det: number = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) continue;
    const tx: number = from.x - ax;
    const ty: number = from.y - ay;
    const tz: number = from.z - az;
    const u: number = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx: number = ty * e1z - tz * e1y;
    const qy: number = tz * e1x - tx * e1z;
    const qz: number = tx * e1y - ty * e1x;
    const v: number = (towards.x * qx + towards.y * qy + towards.z * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const distance: number = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (distance > furthest && distance < limit) furthest = distance;
  }
  return furthest;
}

export function within(soup: Soup, low: Vector3, high: Vector3): Soup {
  const { corners } = soup;
  const floor: readonly number[] = low.toArray();
  const roof: readonly number[] = high.toArray();
  const kept: number[] = [];
  for (let at: number = 0; at < corners.length; at += 9) {
    const meets: boolean = floor.every((least: number, axis: number): boolean => {
      const a: number = corners[at + axis] ?? 0;
      const b: number = corners[at + 3 + axis] ?? 0;
      const c: number = corners[at + 6 + axis] ?? 0;
      return Math.max(a, b, c) >= least && Math.min(a, b, c) <= (roof[axis] ?? 0);
    });
    if (meets) for (let slot: number = 0; slot < 9; slot += 1) kept.push(corners[at + slot] ?? 0);
  }
  return { corners: Float64Array.from(kept) };
}

function roundedRow(row: readonly number[]): number[] {
  const { length } = row;
  return row.map((value: number, column: number): number =>
    Math.max(value, 0.25 * (row[(column + length - 1) % length] ?? value) + 0.5 * value + 0.25 * (row[(column + 1) % length] ?? value)));
}

export function girthOf(soup: Soup, plan: GirthPlan): Girth {
  const { girthStep, girthRow, girthReach, centre, smoothing } = DRAPE_SHAPE;
  const columns: number = 360 / girthStep;
  const count: number = Math.ceil((plan.top - plan.floor) / girthRow) + 1;
  const rowHeight: number = (plan.top - plan.floor) / (count - 1);
  const heightOf = (row: number): number => plan.top - row * rowHeight;
  let rows: number[][] = Array.from({ length: count }, (_: unknown, row: number): number[] => {
    const from: Vector3 = new Vector3(0, heightOf(row), centre);
    const slice: Soup = within(soup, new Vector3(-girthReach, from.y, -girthReach), new Vector3(girthReach, from.y, girthReach));
    return Array.from({ length: columns }, (_column: unknown, column: number): number => {
      const turn: number = radians(column * girthStep);
      return outermost(slice, from, new Vector3(Math.sin(turn), 0, Math.cos(turn)), girthReach);
    });
  });
  for (let pass: number = 0; pass < smoothing; pass += 1) rows = rows.map(roundedRow);
  for (let row: number = 1; row < count; row += 1) {
    const above: number[] = rows[row - 1] ?? [];
    const share: number = heightOf(row) < plan.hanging ? 1 : plan.bridge;
    rows[row] = (rows[row] ?? []).map((value: number, column: number): number => {
      const over: number = above[column] ?? 0;
      return over > value ? value + (over - value) * share : value;
    });
  }
  const cell = (row: number, column: number): number => rows[Math.min(count - 1, Math.max(0, row))]?.[((column % columns) + columns) % columns] ?? 0;
  return (degrees: number, height: number): number => {
    const down: number = Math.min(count - 1, Math.max(0, (plan.top - height) / rowHeight));
    const around: number = degrees / girthStep;
    const row: number = Math.floor(down);
    const column: number = Math.floor(around);
    const s: number = around - column;
    const t: number = down - row;
    return (cell(row, column) * (1 - s) + cell(row, column + 1) * s) * (1 - t) + (cell(row + 1, column) * (1 - s) + cell(row + 1, column + 1) * s) * t;
  };
}

export function facing(surface: Surface, across: number, down: number): Vector3 {
  const { step } = DRAPE_SHAPE;
  const left: number = Math.max(0, across - step);
  const right: number = Math.min(1, across + step);
  const above: number = Math.max(0, down - step);
  const below: number = Math.min(1, down + step);
  const along: Vector3 = surface(right, down).at.clone().sub(surface(left, down).at);
  const fall: Vector3 = surface(across, below).at.clone().sub(surface(across, above).at);
  return fall.cross(along).normalize();
}

export function emptyPart(material: string): ClothPart {
  return { material, positions: [], normals: [], uvs: [], indices: [], degrees: [] };
}

export function addVertex(part: ClothPart, at: Vector3, normal: Vector3, u: number, v: number, degrees: number): void {
  part.positions.push(at.x, at.y, at.z);
  part.normals.push(normal.x, normal.y, normal.z);
  part.uvs.push(u, v);
  part.degrees.push(degrees);
}

function lengthsAlong(points: readonly Vector3[]): readonly number[] {
  let walked: number = 0;
  return points.map((point: Vector3, index: number): number => {
    const before: Vector3 | undefined = points[index - 1];
    if (before !== undefined) walked += before.distanceTo(point);
    return walked;
  });
}

export interface SheetPlan {
  readonly surface: Surface;
  readonly columns: number;
  readonly rows: number;
}

function layer(plan: SheetPlan, material: string, inward: number, flipped: boolean): ClothPart {
  const part: ClothPart = emptyPart(material);
  const { surface, columns, rows } = plan;
  const middle: readonly number[] = lengthsAlong(Array.from({ length: columns + 1 }, (_: unknown, column: number): Vector3 => surface(column / columns, 0.5).at));
  const centre: number = (middle[columns] ?? 0) / 2;
  const falls: readonly number[] = lengthsAlong(Array.from({ length: rows + 1 }, (_: unknown, row: number): Vector3 => surface(0.5, row / rows).at));
  for (let row: number = 0; row <= rows; row += 1) {
    for (let column: number = 0; column <= columns; column += 1) {
      const point: ClothPoint = surface(column / columns, row / rows);
      const normal: Vector3 = facing(surface, column / columns, row / rows);
      const at: Vector3 = point.at.clone().addScaledVector(normal, -inward);
      if (flipped) normal.negate();
      addVertex(part, at, normal, (middle[column] ?? 0) - centre, falls[row] ?? 0, point.degrees);
      if (row === rows || column === columns) continue;
      const corner: number = row * (columns + 1) + column;
      const below: number = corner + columns + 1;
      if (flipped) part.indices.push(corner, corner + 1, below, corner + 1, below + 1, below);
      else part.indices.push(corner, below, corner + 1, corner + 1, below, below + 1);
    }
  }
  return part;
}

export type Edge = 'left' | 'right' | 'hem' | 'top';

const EDGE_PLACES: Readonly<Record<Edge, (along: number, inside: number) => readonly [number, number]>> = {
  left: (along: number, inside: number): readonly [number, number] => [inside, along],
  right: (along: number, inside: number): readonly [number, number] => [1 - inside, along],
  hem: (along: number, inside: number): readonly [number, number] => [along, 1 - inside],
  top: (along: number, inside: number): readonly [number, number] => [along, inside],
};

export function binding(plan: SheetPlan, edge: Edge, width: number, material: string): ClothPart {
  const part: ClothPart = emptyPart(material);
  const { surface } = plan;
  const { thickness, bindLift, bindStep } = DRAPE_SHAPE;
  const place = EDGE_PLACES[edge];
  const steps: number = edge === 'left' || edge === 'right' ? plan.rows : plan.columns;
  const forward: boolean = edge === 'right' || edge === 'top';
  const across: number = Math.max(1, Math.ceil(width / bindStep));
  const rails: number = (across + 1) * 2;
  let walked: number = 0;
  let before: Vector3 | null = null;
  for (let index: number = 0; index <= steps; index += 1) {
    const along: number = index / steps;
    const rim: ClothPoint = surface(...place(along, 0));
    const span: number = Math.max(1e-6, rim.at.distanceTo(surface(...place(along, 0.1)).at) * 10);
    const inside: number = Math.min(0.5, width / span);
    const outward: Vector3 = rim.at.clone().sub(surface(...place(along, 0.05)).at).normalize();
    if (before !== null) walked += before.distanceTo(rim.at);
    before = rim.at;
    for (let rail: number = 0; rail < rails; rail += 1) {
      const front: boolean = rail <= across;
      const share: number = front ? 1 - rail / across : (rail - across - 1) / across;
      const spot: readonly [number, number] = place(along, inside * share);
      const { at, degrees } = surface(...spot);
      const normal: Vector3 = facing(surface, ...spot).multiplyScalar(front ? 1 : -1);
      const point: Vector3 = at.clone().addScaledVector(normal, front ? bindLift : thickness + bindLift);
      if (share === 0) {
        point.addScaledVector(outward, bindLift);
        normal.add(outward).normalize();
      }
      addVertex(part, point, normal, front ? width * (1 - share) : width * (1 + share) + thickness, walked, degrees);
    }
    if (index === steps) continue;
    for (let rail: number = 0; rail < rails - 1; rail += 1) {
      const corner: number = index * rails + rail;
      const next: number = corner + rails;
      if (forward) part.indices.push(corner, next, corner + 1, corner + 1, next, next + 1);
      else part.indices.push(corner, corner + 1, next, corner + 1, next + 1, next);
    }
  }
  return part;
}

export function lined(plan: SheetPlan, cloth: string, lining: string): readonly ClothPart[] {
  return [layer(plan, cloth, 0, false), layer(plan, lining, DRAPE_SHAPE.thickness, true)];
}

export function jewel(at: Vector3, out: Vector3, up: Vector3, wide: number, tall: number, deep: number, material: string): ClothPart {
  const part: ClothPart = emptyPart(material);
  const side: Vector3 = up.clone().cross(out).normalize();
  const upright: Vector3 = out.clone().cross(side).normalize();
  const tip: Vector3 = at.clone().addScaledVector(out, deep);
  const rim: readonly Vector3[] = [[wide, 0], [0, tall], [-wide, 0], [0, -tall]].map(([x, y]: readonly number[]): Vector3 => at.clone().addScaledVector(side, x ?? 0).addScaledVector(upright, y ?? 0));
  rim.forEach((from: Vector3, index: number): void => {
    const to: Vector3 = rim[(index + 1) % rim.length] ?? from;
    const normal: Vector3 = from.clone().sub(tip).cross(to.clone().sub(tip)).normalize();
    const first: number = part.positions.length / 3;
    for (const corner of [tip, from, to]) addVertex(part, corner, normal, corner.x, corner.y, 0);
    part.indices.push(first, first + 1, first + 2);
  });
  return part;
}
