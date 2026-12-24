import { Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { smooth } from './mage-cloth-shape.ts';
import { bodiceOf, bothSides, mix, need, raised, sheet, sleeveOf, slab, spotOn, steps, type Bodice, type BodicePlan, type Cloth, type Field, type Place, type SleevePlan, type Spot } from './mage-tailor.ts';

export interface Figure {
  readonly torso: Field;
  readonly neck: Field;
  readonly shoulders: Soup;
  readonly arms: Soup;
  readonly hair: Soup;
}

export type Hold = 'body' | 'skirt' | 'head' | Vector3;

export interface Stitched {
  readonly part: ClothPart;
  readonly hold: Hold;
}

export type Uniform = Readonly<Record<string, readonly Stitched[]>>;

export const UNIFORM = {
  weave: 5.4,
  waist: { high: 1.052, low: 1.014 },
  bodice: 1.004,
  skirt: 1.034,
  hem: 0.768,
} as const;

const FIT: Omit<BodicePlan, 'open' | 'neckline'> = {
  waist: UNIFORM.bodice,
  pit: 1.165,
  lift: 0.0032,
  armhole: [new Vector3(0.103, 1.213, 0.013), new Vector3(0.112, 1.252, -0.022), new Vector3(0.103, 1.213, -0.063)],
  columns: 12,
  down: 15,
  over: 26,
  core: new Vector3(0.6, 1.165, -0.018),
  reach: 0.17,
  passes: 6,
};

const ARM: Omit<SleevePlan, 'length' | 'rows' | 'full'> = {
  from: new Vector3(0.112, 1.218, -0.024),
  to: new Vector3(0.289, 1.107, -0.02),
  lift: 0.0032,
  limit: 0.055,
  thin: 0.034,
};

const SHADE = { core: -0.018, rise: 0.22, share: 0.62, side: 0.125, arm: 0.15, bust: 1.17, shoulder: 1.22 } as const;

export function evened(part: ClothPart): ClothPart {
  const normals: number[] = [];
  for (let index: number = 0; index < part.positions.length; index += 3) {
    const at: Vector3 = new Vector3().fromArray(part.positions, index);
    const normal: Vector3 = new Vector3().fromArray(part.normals, index);
    const round: Vector3 = new Vector3(at.x, 0, at.z - SHADE.core).normalize().setY(SHADE.rise).normalize();
    const share: number = SHADE.share * (1 - smooth(SHADE.side, SHADE.arm, Math.abs(at.x))) * (1 - smooth(SHADE.bust, SHADE.shoulder, at.y));
    normals.push(...normal.lerp(round.multiplyScalar(normal.dot(round) < 0 ? -1 : 1), share).normalize().toArray());
  }
  return { ...part, normals };
}

export function cutBodice(figure: Figure, neck: Pick<BodicePlan, 'open' | 'neckline'>, change: Partial<BodicePlan> = {}): Bodice {
  return bodiceOf(figure.torso, figure.shoulders, { ...FIT, ...neck, ...change });
}

export function cutSleeve(figure: Figure, bodice: Bodice, plan: Pick<SleevePlan, 'length' | 'rows' | 'full'>): Cloth {
  return sleeveOf(bodice, figure.arms, { ...ARM, ...plan });
}

export function cloth(piece: Cloth): ClothPart {
  return sheet('cloth', piece, UNIFORM.weave);
}

export function onBody(part: ClothPart): Stitched {
  return { part: evened(part), hold: 'body' };
}

export function onBoth(part: ClothPart): Stitched {
  return onBody(bothSides(part));
}

export function onSkirt(part: ClothPart): Stitched {
  return { part, hold: 'skirt' };
}

export function onHead(part: ClothPart): Stitched {
  return { part, hold: 'head' };
}

export function pathOn(piece: Cloth, places: readonly Place[]): readonly Spot[] {
  return places.map((place: Place): Spot => spotOn(piece, place));
}

export function lifted(path: readonly Spot[], lift: number): readonly Vector3[] {
  return path.map((spot: Spot): Vector3 => raised(spot, lift));
}

export function frontRow({ plan }: Bodice, height: number): number {
  return ((height - plan.waist) / (plan.pit - plan.waist)) * plan.down;
}

export function frontSpot(piece: Cloth, row: number): Spot {
  const { at, normal } = spotOn(piece, { row, column: 0 });
  return { at: at.setX(0), normal: normal.setX(0).normalize() };
}

export function napeRow({ grid, plan }: Bodice): number {
  const found: number = grid.findIndex((line: readonly Vector3[], row: number): boolean => row > plan.down + plan.over / 2 && need(line[0], 'neck').x === 0);
  return found < 0 ? plan.down + plan.over : found;
}

export function spotNear(piece: Cloth, at: Vector3): Spot {
  let nearest: Place = { row: 0, column: 0 };
  let least: number = Infinity;
  for (const [row, line] of piece.grid.entries()) {
    for (const [column, point] of line.entries()) {
      const far: number = point.distanceTo(at);
      if (far < least) [least, nearest] = [far, { row, column }];
    }
  }
  return spotOn(piece, nearest);
}

export function acrossBy(piece: Cloth, row: number, metres: number): number {
  const columns: number = need(piece.grid[0], 'row').length - 1;
  let run: number = 0;
  let before: Vector3 = spotOn(piece, { row, column: 0 }).at;
  for (let column: number = 1; column <= columns; column += 1) {
    const at: Vector3 = spotOn(piece, { row, column }).at;
    const step: number = at.distanceTo(before);
    if (run + step >= metres) return column - 1 + (metres - run) / step;
    run += step;
    before = at;
  }
  return columns;
}

export interface CollarPlan {
  readonly from: number;
  readonly to: number;
  readonly along: number;
  readonly lift: number;
  readonly width: (share: number) => number;
}

export interface Collar {
  readonly cloth: Cloth;
  readonly edge: readonly Vector3[];
}

export function collarOf(bodice: Bodice, { from, to, along, lift, width }: CollarPlan): Collar {
  const at = (u: number, v: number): Place => {
    const row: number = mix(from, to, v);
    return { row, column: acrossBy(bodice, row, u * width(v)) };
  };
  return {
    cloth: slab(bodice, at, { across: 3, along, lift: (u: number): number => lift * (1 + 0.5 * smooth(0, 1, u)) }),
    edge: lifted(pathOn(bodice, steps(along).map((v: number): Place => at(1, v))), lift * 1.5),
  };
}

export function strip(piece: Cloth, rows: readonly [number, number], columns: readonly [number, number], across: number, lift: number): Cloth {
  return slab(piece, (u: number, v: number): Place => ({ row: mix(rows[0], rows[1], v), column: mix(columns[0], columns[1], u) }), { across, along: 2, lift });
}
