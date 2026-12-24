import { CatmullRomCurve3, Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { addVertex, emptyPart, outermost, radians, smooth, within } from './mage-cloth-shape.ts';

const TAILOR = {
  weld: 5e4,
  span: 2 ** 17,
  slice: 0.0008,
  sliver: 1e-9,
  base: 0.0003,
  nudge: 0.02,
  clear: { rounds: 2, share: 0.7, spots: [[0.5, 0.5], [0, 0.5], [0.5, 0], [0.25, 0.25], [0.75, 0.75], [0.25, 0.75], [0.75, 0.25]] },
} as const;

export type Grid = readonly (readonly Vector3[])[];
export type Facing = 1 | -1;

export interface Cloth {
  readonly grid: Grid;
  readonly facing: Facing;
}

export interface Spot {
  readonly at: Vector3;
  readonly normal: Vector3;
}

export interface Place {
  readonly row: number;
  readonly column: number;
}

export function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

export function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

export function steps(count: number): readonly number[] {
  return Array.from({ length: count + 1 }, (_: unknown, index: number): number => index / count);
}

function runOf(points: readonly Vector3[]): readonly number[] {
  let run: number = 0;
  return points.map((point: Vector3, index: number): number => {
    run += index === 0 ? 0 : point.distanceTo(need(points[index - 1], 'point'));
    return run;
  });
}

function pointOf(part: ClothPart, index: number): Vector3 {
  return new Vector3().fromArray(part.positions, index * 3);
}

function placeOf(at: Vector3): number {
  const step = (value: number): number => Math.round(value * TAILOR.weld) + TAILOR.span / 2;
  return (step(at.x) * TAILOR.span + step(at.y - 1)) * TAILOR.span + step(at.z);
}

export function softened(part: ClothPart): ClothPart {
  const facing: Map<number, Vector3> = new Map<number, Vector3>();
  const kept: number[] = [];
  for (let slot: number = 0; slot < part.indices.length; slot += 3) {
    const corners: readonly number[] = part.indices.slice(slot, slot + 3);
    const [a, b, c] = corners.map((corner: number): Vector3 => pointOf(part, corner));
    if (a === undefined || b === undefined || c === undefined) continue;
    const turn: Vector3 = b.clone().sub(a).cross(c.clone().sub(a));
    if (turn.length() < TAILOR.sliver) continue;
    kept.push(...corners);
    for (const at of [a, b, c]) facing.set(placeOf(at), (facing.get(placeOf(at)) ?? new Vector3()).add(turn));
  }
  const normals: number[] = [];
  for (let index: number = 0; index < part.positions.length / 3; index += 1) normals.push(...(facing.get(placeOf(pointOf(part, index))) ?? new Vector3(0, 1, 0)).clone().normalize().toArray());
  return { ...part, normals, indices: kept };
}

export function sheet(material: string, { grid, facing }: Cloth, perMetre: number): ClothPart {
  const part: ClothPart = emptyPart(material);
  const columns: number = need(grid[0], 'row').length;
  const across: readonly number[] = runOf(need(grid[Math.floor(grid.length / 2)], 'row'));
  const down: readonly number[] = runOf(grid.map((line: readonly Vector3[]): Vector3 => need(line[Math.floor(columns / 2)], 'column')));
  for (const [row, line] of grid.entries()) for (const [column, at] of line.entries()) addVertex(part, at, new Vector3(0, 1, 0), need(across[column], 'width') * perMetre, need(down[row], 'length') * perMetre);
  for (let row: number = 0; row + 1 < grid.length; row += 1) {
    for (let column: number = 0; column + 1 < columns; column += 1) {
      const at: number = row * columns + column;
      const under: number = at + columns;
      if (facing > 0) part.indices.push(at, under, at + 1, at + 1, under, under + 1);
      else part.indices.push(at, at + 1, under, at + 1, under + 1, under);
    }
  }
  return softened(part);
}

function flipped(values: readonly number[]): number[] {
  return values.map((value: number, index: number): number => (index % 3 === 0 ? -value : value));
}

export function mirrored(part: ClothPart): ClothPart {
  const indices: number[] = [];
  for (let slot: number = 0; slot < part.indices.length; slot += 3) indices.push(need(part.indices[slot], 'corner'), need(part.indices[slot + 2], 'corner'), need(part.indices[slot + 1], 'corner'));
  return { material: part.material, positions: flipped(part.positions), normals: flipped(part.normals), uvs: [...part.uvs], indices };
}

export function sewn(material: string, parts: readonly ClothPart[]): ClothPart {
  const whole: ClothPart = emptyPart(material);
  for (const part of parts) {
    const first: number = whole.positions.length / 3;
    for (const index of part.indices) whole.indices.push(first + index);
    for (const key of ['positions', 'normals', 'uvs'] as const) for (const value of part[key]) whole[key].push(value);
  }
  return whole;
}

export function bothSides(part: ClothPart): ClothPart {
  return softened(sewn(part.material, [part, mirrored(part)]));
}

export function lined(part: ClothPart): ClothPart {
  const inside: ClothPart = { ...emptyPart(part.material), uvs: [...part.uvs] };
  for (let index: number = 0; index < part.positions.length / 3; index += 1) {
    const normal: Vector3 = new Vector3().fromArray(part.normals, index * 3);
    inside.positions.push(...pointOf(part, index).addScaledVector(normal, -TAILOR.base).toArray());
    inside.normals.push(...normal.negate().toArray());
  }
  for (let slot: number = 0; slot < part.indices.length; slot += 3) inside.indices.push(need(part.indices[slot], 'corner'), need(part.indices[slot + 2], 'corner'), need(part.indices[slot + 1], 'corner'));
  return sewn(part.material, [part, inside]);
}

export interface GirthPlan {
  readonly low: number;
  readonly high: number;
  readonly step: number;
  readonly angles: number;
  readonly middle: number;
  readonly reach: number;
  readonly passes: number;
}

export interface Field {
  readonly plan: GirthPlan;
  readonly rows: readonly (readonly number[])[];
}

type Flat = readonly [number, number];

function turnOf(a: Flat, b: Flat, c: Flat): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function halfHull(list: readonly Flat[]): readonly Flat[] {
  const kept: Flat[] = [];
  for (const point of list) {
    while (kept.length >= 2 && turnOf(need(kept.at(-2), 'corner'), need(kept.at(-1), 'corner'), point) <= 0) kept.pop();
    kept.push(point);
  }
  return kept.slice(0, -1);
}

export function hullOf(points: readonly Flat[]): readonly Flat[] {
  const sorted: readonly Flat[] = points.toSorted((a: Flat, b: Flat): number => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  return [...halfHull(sorted), ...halfHull(sorted.toReversed())];
}

function hullReach(hull: readonly Flat[], towards: Flat): number {
  let reach: number = Infinity;
  for (const [index, from] of hull.entries()) {
    const to: Flat = need(hull[(index + 1) % hull.length], 'corner');
    const out: Flat = [to[1] - from[1], from[0] - to[0]];
    const along: number = out[0] * towards[0] + out[1] * towards[1];
    if (along > 0) reach = Math.min(reach, (out[0] * from[0] + out[1] * from[1]) / along);
  }
  return reach;
}

function flatOf(angle: number): Flat {
  return [Math.sin(radians(angle)), Math.cos(radians(angle))];
}

export function girthOf(soup: Soup, plan: GirthPlan): Field {
  const { low, high, step, angles, middle, reach, passes } = plan;
  const ways: readonly Flat[] = Array.from({ length: angles }, (_: unknown, index: number): Flat => flatOf((index * 360) / angles));
  const body: readonly (readonly number[])[] = Array.from({ length: Math.round((high - low) / step) + 1 }, (_: unknown, row: number): readonly number[] => {
    const height: number = low + row * step;
    const slice: Soup = within(soup, new Vector3(-reach, height - TAILOR.slice, -reach), new Vector3(reach, height + TAILOR.slice, reach));
    const from: Vector3 = new Vector3(0, height, middle);
    const found: readonly number[] = ways.map(([x, z]: Flat): number => outermost(slice, from, new Vector3(x, 0, z), reach));
    const even: readonly number[] = found.map((far: number, index: number): number => Math.max(far, found[(angles - index) % angles] ?? 0));
    const hull: readonly Flat[] = hullOf(ways.flatMap(([x, z]: Flat, index: number): readonly Flat[] => {
      const far: number = need(even[index], 'reach');
      return far > 0 ? [[x * far, z * far]] : [];
    }));
    const line: readonly number[] = ways.map((way: Flat): number => hullReach(hull, way));
    if (!line.every((far: number): boolean => far > 0 && Number.isFinite(far))) throw new Error(`No body all the way round at height ${height.toFixed(4)}`);
    return line;
  });
  let rows: readonly (readonly number[])[] = body;
  for (let pass: number = 0; pass < passes; pass += 1) {
    const last: readonly (readonly number[])[] = rows;
    rows = body.map((line: readonly number[], row: number): readonly number[] => line.map((far: number, column: number): number => {
      const above: number = last[row + 1]?.[column] ?? far;
      const below: number = last[row - 1]?.[column] ?? far;
      return Math.max(far, (above + below) / 2);
    }));
  }
  return { plan, rows };
}

export function reachOn({ plan, rows }: Field, angle: number, height: number): number {
  const turn: number = ((((angle % 360) + 360) % 360) * plan.angles) / 360;
  const row: number = Math.min(rows.length - 1, Math.max(0, (height - plan.low) / plan.step));
  const at = (line: number): number => {
    const values: readonly number[] = need(rows[line], 'height');
    const column: number = Math.floor(turn);
    return mix(need(values[column % plan.angles], 'angle'), need(values[(column + 1) % plan.angles], 'angle'), turn - column);
  };
  const under: number = Math.floor(row);
  return mix(at(under), at(Math.min(rows.length - 1, under + 1)), row - under);
}

export function onField(field: Field, angle: number, height: number, lift: number): Vector3 {
  const [x, z] = flatOf(angle);
  const far: number = reachOn(field, angle, height) + lift;
  return new Vector3(x * far, height, field.plan.middle + z * far);
}

export function spotOn({ grid, facing }: Cloth, { row, column }: Place): Spot {
  const rows: number = grid.length - 1;
  const columns: number = need(grid[0], 'row').length - 1;
  const at = (down: number, across: number): Vector3 => {
    const [y, x] = [Math.min(rows, Math.max(0, down)), Math.min(columns, Math.max(0, across))];
    const [y0, x0] = [Math.min(rows - 1, Math.floor(y)), Math.min(columns - 1, Math.floor(x))];
    const corner = (i: number, j: number): Vector3 => need(need(grid[y0 + i], 'row')[x0 + j], 'column');
    return corner(0, 0).clone().lerp(corner(0, 1), x - x0).lerp(corner(1, 0).clone().lerp(corner(1, 1), x - x0), y - y0);
  };
  const along: Vector3 = at(row + TAILOR.nudge * rows, column).sub(at(row - TAILOR.nudge * rows, column));
  const over: Vector3 = at(row, column + TAILOR.nudge * columns).sub(at(row, column - TAILOR.nudge * columns));
  return { at: at(row, column), normal: along.cross(over).multiplyScalar(facing).normalize() };
}

export function raised(spot: Spot, lift: number): Vector3 {
  return spot.at.clone().addScaledVector(spot.normal, lift);
}

export interface SlabPlan {
  readonly across: number;
  readonly along: number;
  readonly lift: number | ((u: number, v: number) => number);
}

export function slab(cloth: Cloth, shape: (u: number, v: number) => Place, { across, along, lift }: SlabPlan): Cloth {
  const us: readonly number[] = [0, ...steps(across), 1];
  const vs: readonly number[] = [0, ...steps(along), 1];
  const grid: Grid = vs.map((v: number, row: number): readonly Vector3[] => us.map((u: number, column: number): Vector3 => {
    const wall: boolean = row === 0 || row === vs.length - 1 || column === 0 || column === us.length - 1;
    return raised(spotOn(cloth, shape(u, v)), wall ? TAILOR.base : typeof lift === 'number' ? lift : lift(u, v));
  }));
  return { grid, facing: cloth.facing };
}

export interface BeltPlan {
  readonly high: number;
  readonly low: number;
  readonly lift: number;
  readonly columns: number;
}

export function belt(field: Field, { high, low, lift, columns }: BeltPlan): Cloth {
  const rows: readonly (readonly [number, number])[] = [[high, TAILOR.base], [high, lift], [(high + low) / 2, lift * 1.15], [low, lift], [low, TAILOR.base]];
  return { grid: rows.map(([height, over]: readonly [number, number]): readonly Vector3[] => steps(columns).map((share: number): Vector3 => onField(field, share * 360, height, over))), facing: 1 };
}

export interface BodicePlan {
  readonly waist: number;
  readonly pit: number;
  readonly lift: number;
  readonly open: (height: number) => number;
  readonly neckline: readonly Vector3[];
  readonly armhole: readonly Vector3[];
  readonly columns: number;
  readonly down: number;
  readonly over: number;
  readonly core: Vector3;
  readonly reach: number;
  readonly passes: number;
}

export interface Bodice extends Cloth {
  readonly plan: BodicePlan;
}

function openAngle(field: Field, plan: BodicePlan, height: number): number {
  const half: number = plan.open(height);
  let angle: number = 0;
  for (let round: number = 0; round < 6; round += 1) angle = (Math.asin(Math.min(1, half / (reachOn(field, angle, height) + plan.lift))) * 180) / Math.PI;
  return angle;
}

function cleared(grid: Grid, [from, to]: readonly [number, number], shoulders: Soup, { core, reach, lift }: BodicePlan): Grid {
  let now: Grid = grid;
  for (let round: number = 0; round < TAILOR.clear.rounds; round += 1) {
    const push: readonly number[][] = now.map((line: readonly Vector3[]): number[] => line.map((): number => 0));
    const cell = (row: number, column: number): Vector3 => need(need(now[row], 'row')[column], 'column');
    for (let row: number = from; row < to; row += 1) {
      for (let column: number = 0; column + 1 < need(now[row], 'row').length; column += 1) {
        const corners: readonly Place[] = [{ row, column }, { row, column: column + 1 }, { row: row + 1, column }, { row: row + 1, column: column + 1 }];
        for (const [u, v] of TAILOR.clear.spots) {
          const at: Vector3 = cell(row, column).clone().lerp(cell(row, column + 1), u).lerp(cell(row + 1, column).clone().lerp(cell(row + 1, column + 1), u), v);
          const heart: Vector3 = new Vector3(at.x * core.x, core.y, core.z);
          const way: Vector3 = at.clone().sub(heart);
          const lack: number = outermost(shoulders, heart, way.clone().normalize(), reach) + lift * TAILOR.clear.share - way.length();
          for (const corner of corners) {
            const line: number[] = need(push[corner.row], 'row');
            line[corner.column] = Math.max(line[corner.column] ?? 0, lack);
          }
        }
      }
    }
    now = now.map((line: readonly Vector3[], row: number): readonly Vector3[] => line.map((at: Vector3, column: number): Vector3 => at.clone().addScaledVector(at.clone().sub(new Vector3(at.x * core.x, core.y, core.z)).normalize(), need(need(push[row], 'row')[column], 'push'))));
  }
  return now;
}

export function bodiceOf(field: Field, shoulders: Soup, plan: BodicePlan): Bodice {
  const { waist, pit, lift, columns, down, over, core, reach, passes } = plan;
  const torso = (height: number, from: number): readonly Vector3[] => steps(columns).map((share: number): Vector3 => {
    const at: Vector3 = onField(field, mix(from, 90, share), height, lift);
    return from === 180 && share === 0 ? at.setX(0) : at;
  });
  const front: Grid = steps(down).map((share: number): readonly Vector3[] => {
    const height: number = mix(waist, pit, share);
    return torso(height, openAngle(field, plan, height));
  });
  const back: Grid = steps(down).map((share: number): readonly Vector3[] => torso(mix(pit, waist, share), 180));
  const [first, last] = [need(front.at(-1), 'front'), need(back[0], 'back')];
  const edge = (column: number, through: readonly Vector3[]): readonly Vector3[] => new CatmullRomCurve3([need(first[column], 'start'), ...through, need(last[column], 'end')], false, 'centripetal').getSpacedPoints(over);
  const necks: readonly Vector3[] = edge(0, plan.neckline).map((at: Vector3): Vector3 => at.setX(at.x < TAILOR.base ? 0 : at.x));
  const arms: readonly Vector3[] = edge(columns, plan.armhole);
  const placed = (guide: Vector3, floor: number): Vector3 => {
    const from: Vector3 = new Vector3(guide.x * core.x, core.y, core.z);
    const way: Vector3 = guide.clone().sub(from);
    const far: number = way.length();
    const hit: number = outermost(shoulders, from, way.normalize(), reach);
    return from.addScaledVector(way, hit === 0 ? far : Math.max(hit + lift, floor * far));
  };
  let yoke: Grid = steps(over).map((t: number, row: number): readonly Vector3[] => steps(columns).map((share: number, column: number): Vector3 => {
    if (row === 0) return need(first[column], 'front');
    if (row === over) return need(last[column], 'back');
    const flat = (from: Vector3, to: Vector3): Vector3 => from.clone().lerp(to, share);
    const guide: Vector3 = flat(need(necks[row], 'neck'), need(arms[row], 'arm'))
      .addScaledVector(need(first[column], 'front').clone().sub(flat(need(first[0], 'front'), need(first[columns], 'front'))), (1 - t) ** 3)
      .addScaledVector(need(last[column], 'back').clone().sub(flat(need(last[0], 'back'), need(last[columns], 'back'))), t ** 3);
    const at: Vector3 = placed(guide, 0);
    return guide.x === 0 ? at.setX(0) : at;
  }));
  for (let pass: number = 0; pass < passes; pass += 1) {
    const now: Grid = yoke;
    yoke = now.map((line: readonly Vector3[], row: number): readonly Vector3[] => line.map((at: Vector3, column: number): Vector3 => {
      if (row === 0 || row === over) return at;
      const [above, under] = [need(now[row - 1], 'row')[column], need(now[row + 1], 'row')[column]];
      const eased: Vector3 = at.clone().multiplyScalar(2).add(need(above, 'above')).add(need(under, 'under')).divideScalar(4);
      const settled: Vector3 = placed(eased, 1);
      return at.x === 0 ? settled.setX(0) : settled;
    }));
  }
  return { grid: cleared([...front, ...yoke.slice(1, -1), ...back], [down - 1, down + over], shoulders, plan), facing: -1, plan };
}

export interface SleevePlan {
  readonly from: Vector3;
  readonly to: Vector3;
  readonly length: number;
  readonly rows: number;
  readonly lift: number;
  readonly limit: number;
  readonly thin: number;
  readonly full: (along: number, turn: number) => number;
}

export function sleeveOf(bodice: Bodice, arms: Soup, plan: SleevePlan): Cloth {
  const { down, over, columns } = bodice.plan;
  const { from, length, rows, lift, limit, thin, full } = plan;
  const axis: Vector3 = plan.to.clone().sub(from).normalize();
  const hole: readonly Vector3[] = bodice.grid.slice(down, down + over + 1).map((line: readonly Vector3[]): Vector3 => need(line[columns], 'armhole'));
  const strips: readonly (readonly Vector3[])[] = hole.map((edge: Vector3, column: number): readonly Vector3[] => {
    const away: Vector3 = edge.clone().sub(from);
    const start: number = away.dot(axis);
    const out: Vector3 = away.addScaledVector(axis, -start);
    const first: number = out.length();
    out.normalize();
    return steps(rows).map((share: number): Vector3 => {
      const run: number = mix(start, length, share);
      const centre: Vector3 = from.clone().addScaledVector(axis, run);
      const hit: number = outermost(arms, centre, out, limit);
      const wide: number = (hit === 0 ? thin : hit) + lift + full(share, column / over);
      return share === 0 ? edge : centre.addScaledVector(out, mix(first, wide, smooth(0, 0.35, share)));
    });
  });
  return { grid: steps(rows).map((_: number, row: number): readonly Vector3[] => strips.map((strip: readonly Vector3[]): Vector3 => need(strip[row], 'sleeve'))), facing: 1 };
}

export function hemmed(cloth: Cloth, depth: number): Cloth {
  const last: number = cloth.grid.length - 1;
  const columns: number = need(cloth.grid[0], 'row').length;
  const turn = (inwards: number, back: number): readonly Vector3[] => Array.from({ length: columns }, (_: unknown, column: number): Vector3 => {
    const spot: Spot = spotOn(cloth, { row: last, column });
    const before: Vector3 = need(need(cloth.grid[last - 1], 'row')[column], 'column');
    return raised(spot, -inwards).addScaledVector(before.clone().sub(spot.at).normalize(), back);
  });
  return { grid: [...cloth.grid, turn(depth * 0.5, 0), turn(depth, depth)], facing: cloth.facing };
}

export interface SkirtPlan {
  readonly top: number;
  readonly hem: number;
  readonly rows: number;
  readonly columns: number;
  readonly start: number;
  readonly room: (angle: number, down: number) => number;
}

export function skirtOf(field: Field, { top, hem, rows, columns, start, room }: SkirtPlan): Cloth {
  const widest: number[] = Array.from({ length: columns + 1 }, (): number => 0);
  return {
    grid: steps(rows).map((down: number): readonly Vector3[] => {
      const height: number = mix(top, hem, down);
      return steps(columns).map((share: number, column: number): Vector3 => {
        const angle: number = start + (share % 1) * 360;
        const far: number = Math.max(need(widest[column], 'width'), reachOn(field, angle, height));
        widest[column] = far;
        const [x, z] = flatOf(angle);
        const out: number = far + room(angle, down);
        return new Vector3(x * out, height, field.plan.middle + z * out);
      });
    }),
    facing: 1,
  };
}
