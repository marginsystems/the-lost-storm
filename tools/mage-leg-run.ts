import { Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { addVertex, emptyPart, outermost, radians, smooth } from './mage-cloth-shape.ts';
import { footPoint, turnAt, type Last } from './mage-foot.ts';
import { legCentre, legOnly, sliceAt, type LegSide } from './mage-net-shape.ts';
import { mirrored, mix, need, softened } from './mage-tailor.ts';
import { blended, type Shares } from './mage-worn-parts.ts';

interface Curve {
  readonly turn: number;
  readonly wide: number;
  readonly at: number;
  readonly tall: number;
  readonly out: number;
}

export const RUN = {
  sides: 44,
  ankle: 0.2,
  eased: 0.3,
  widens: 2.7,
  slim: { by: 0.1, low: 0.2, high: 0.345 },
  hem: 0.465,
  over: 0.0004,
  bends: 0.415,
  axis: { low: 0.36, high: 0.6 },
  knee: { from: 0.225, full: 0.3, eases: 0.535, to: 0.588, soft: 0.0012 },
  round: { low: 0.205, step: 0.005, rows: 90, tall: 0.025, turns: 72, wide: 12 },
  curves: [
    { turn: -7, wide: 30, at: 0.528, tall: 0.021, out: 0.0041 },
    { turn: -7, wide: 26, at: 0.478, tall: 0.034, out: 0.0032 },
    { turn: 90, wide: 48, at: 0.505, tall: 0.034, out: 0.0028 },
    { turn: -90, wide: 48, at: 0.507, tall: 0.034, out: 0.0032 },
    { turn: 180, wide: 50, at: 0.508, tall: 0.036, out: 0.003 },
  ],
  cap: { at: 0.489, tall: 0.02, share: 0.3, front: 45, side: 100, above: 0.56, least: 0.002 },
  reach: 0.16,
  step: 0.009,
  near: 0.25,
  foot: 0.5,
  bare: { top: 0.59, around: 1, along: 1 },
  calm: { low: 0.36, high: 0.564, ease: 0.034, spread: 0.036, front: 55, side: 110 },
  tuck: { lift: 0.0009, in: -0.0011, from: 0.55, to: 0.586, shaded: 0.515, settled: 0.562 },
} as const satisfies { readonly curves: readonly Curve[] } & Readonly<Record<string, unknown>>;

export interface BareLeg {
  readonly shin: Soup;
  readonly thigh: Soup;
}

export interface RunPlan {
  readonly top: number;
  readonly last: Last;
  readonly lift: number | ((height: number) => number);
  readonly end: (turn: number) => number;
  readonly floor?: number;
  readonly fold?: number;
  readonly around: number;
  readonly along: number;
  readonly material: string;
}

function onLeft(soup: Soup, side: LegSide): Soup {
  return legOnly(side === 'left' ? soup : { corners: soup.corners.map((value: number, index: number): number => (index % 3 === 0 ? -value : value)) }, 'left');
}

export function legOn(skin: BareLeg, side: LegSide): BareLeg {
  return { shin: onLeft(skin.shin, side), thigh: onLeft(skin.thigh, side) };
}

function heartOf({ shin, thigh }: BareLeg, height: number): Vector3 {
  const { axis: { low, high }, ankle } = RUN;
  if (height >= high) return legCentre(thigh, height);
  const between = (from: Soup, start: number, to: Soup, end: number): Vector3 => legCentre(from, start).lerp(legCentre(to, end), (height - start) / (end - start));
  return height > low ? between(shin, low, thigh, high) : between(shin, ankle, shin, low);
}

function barePerTurn(leg: BareLeg, outs: readonly Vector3[], height: number): readonly number[] {
  const centre: Vector3 = heartOf(leg, height);
  const slice: ReturnType<typeof sliceAt> = sliceAt(height > RUN.hem ? leg.thigh : leg.shin, height);
  return outs.map((out: Vector3): number => {
    const far: number = outermost(slice, centre, out, RUN.reach);
    if (far === 0) throw new Error(`The leg is open at ${height}`);
    return far;
  });
}

function bareFar(leg: BareLeg, out: Vector3, height: number): number {
  return need(barePerTurn(leg, [out], height)[0], 'far');
}

function kneeShare(height: number): number {
  const { from, full, eases, to } = RUN.knee;
  return smooth(from, full, height) * (1 - smooth(eases, to, height));
}

type Ringed = readonly (readonly number[])[];

function mellowed(values: readonly number[], spread: number, round: boolean): readonly number[] {
  const far: number = Math.ceil(spread * 3);
  const count: number = values.length;
  return values.map((_: number, at: number): number => {
    let [sum, weight]: [number, number] = [0, 0];
    for (let away: number = -far; away <= far; away += 1) {
      const from: number = round ? (at + away + count) % count : at + away;
      const value: number | undefined = values[from];
      if (value === undefined) continue;
      const share: number = Math.exp(-0.5 * (away / spread) ** 2);
      sum += share * value;
      weight += share;
    }
    return sum / weight;
  });
}

const ringed: WeakMap<BareLeg, Ringed> = new WeakMap();

function ringsOf(leg: BareLeg): Ringed {
  const known: Ringed | undefined = ringed.get(leg);
  if (known !== undefined) return known;
  const { low, step, rows, tall, turns, wide } = RUN.round;
  const outs: readonly Vector3[] = Array.from({ length: turns }, (_: unknown, turn: number): Vector3 => new Vector3(Math.sin(radians((turn * 360) / turns)), 0, Math.cos(radians((turn * 360) / turns))));
  const raw: Ringed = Array.from({ length: rows + 1 }, (_: unknown, row: number): readonly number[] => {
    const around: readonly number[] = barePerTurn(leg, outs, low + row * step);
    return mellowed(around, (wide * turns) / 360, true);
  });
  const columns: Ringed = outs.map((_: Vector3, turn: number): readonly number[] => mellowed(raw.map((ring: readonly number[]): number => need(ring[turn], 'turn')), tall / step, false));
  const made: Ringed = raw.map((_: readonly number[], row: number): readonly number[] => columns.map((column: readonly number[]): number => need(column[row], 'row')));
  ringed.set(leg, made);
  return made;
}

function rounded(leg: BareLeg, out: Vector3, height: number): number {
  const { low, step, turns } = RUN.round;
  const rings: Ringed = ringsOf(leg);
  const [row, turn] = [(height - low) / step, ((((Math.atan2(out.x, out.z) * 180) / Math.PI + 360) % 360) * turns) / 360];
  const [under, before] = [Math.floor(row), Math.floor(turn)];
  const read = (up: number, on: number): number => need(need(rings[under + up], 'ring')[(before + on) % turns], 'turn');
  return mix(mix(read(0, 0), read(0, 1), turn - before), mix(read(1, 0), read(1, 1), turn - before), row - under);
}

function curved(out: Vector3, height: number): number {
  const turn: number = (Math.atan2(out.x, out.z) * 180) / Math.PI;
  return RUN.curves.reduce((sum: number, { turn: middle, wide, at, tall, out: by }: Curve): number => {
    const away: number = Math.abs(((turn - middle + 540) % 360) - 180);
    return sum + by * Math.exp(-((away / wide) ** 2) - ((height - at) / tall) ** 2);
  }, 0);
}

function farAt(leg: BareLeg, out: Vector3, height: number): number {
  const bare: number = bareFar(leg, out, height);
  const share: number = kneeShare(height);
  if (share === 0) return bare;
  const over: number = share * (rounded(leg, out, height) + curved(out, height) - bare);
  return height > RUN.hem ? bare + (over + Math.hypot(over, share * RUN.knee.soft)) / 2 : bare + over;
}

export function underKnee(leg: BareLeg, at: Vector3): Vector3 {
  if (kneeShare(at.y) === 0 || at.y <= RUN.hem) return at;
  const centre: Vector3 = heartOf(leg, at.y);
  const out: Vector3 = at.clone().sub(centre).normalize();
  return centre.addScaledVector(out, bareFar(leg, out, at.y));
}

export function kneeCap(leg: BareLeg, at: Vector3): number {
  const { at: middle, tall, share, front, side } = RUN.cap;
  const near: number = share * Math.exp(-(((at.y - middle) / tall) ** 2));
  if (near < RUN.cap.least) return 0;
  const { x, z }: Vector3 = at.clone().sub(heartOf(leg, at.y));
  const away: number = Math.abs((Math.atan2(x, z) * 180) / Math.PI);
  return near * (1 - smooth(front, side, away));
}

export function legPoint(leg: BareLeg, turn: number, height: number, plan: Pick<RunPlan, 'last' | 'lift'>): Vector3 {
  const { ankle, eased, widens, slim } = RUN;
  const lift: number = typeof plan.lift === 'number' ? plan.lift : plan.lift(height);
  const out: Vector3 = new Vector3(Math.sin(radians(turn)), 0, Math.cos(radians(turn)));
  const centre: Vector3 = heartOf(leg, height);
  const own: Vector3 = out.clone().multiplyScalar(farAt(leg, out, height) * (1 - slim.by * (1 - smooth(slim.low, slim.high, height))) + lift);
  if (height >= eased) return centre.add(own);
  const joined: Vector3 = footPoint(plan.last, 0, turn).sub(legCentre(leg.shin, ankle)).setY(0).multiplyScalar(1 + widens * (height - ankle));
  return centre.add(joined.lerp(own, smooth(ankle, eased, height)));
}

export function sharedRows(top: number, floor: number): readonly number[] {
  const { ankle, step, near } = RUN;
  const [highest, lowest] = [Math.ceil((top - ankle) / step - near) - 1, Math.floor((floor - ankle) / step + near) + 1];
  return [top, ...Array.from({ length: Math.max(0, highest - lowest + 1) }, (_: unknown, row: number): number => ankle + (highest - row) * step), floor];
}

export function footRows(end: number): readonly number[] {
  const { foot } = RUN;
  return [...Array.from({ length: Math.ceil(end / foot) }, (_: unknown, row: number): number => row * foot), end];
}

function calmed(part: ClothPart): ClothPart {
  const { low, high, ease, spread, front, side } = RUN.calm;
  const across: number = RUN.sides + 1;
  const last: number = part.positions.length / 3 / across - 1;
  const far: number = Math.ceil((spread * 3) / RUN.step);
  const ownAt = (row: number, column: number): Vector3 => new Vector3().fromArray(part.normals, (Math.min(last, Math.max(0, row)) * across + column) * 3);
  const normals: number[] = [...part.normals];
  for (let row: number = 0; row <= last; row += 1) {
    for (let column: number = 0; column < across; column += 1) {
      const at: number = (row * across + column) * 3;
      const height: number = part.positions[at + 1] ?? 0;
      const away: number = Math.abs(((turnAt(column % RUN.sides, RUN.sides) + 540) % 360) - 180);
      const share: number = smooth(low, low + ease, height) * (1 - smooth(high - ease, high, height)) * smooth(front, side, away);
      if (share === 0) continue;
      const calm: Vector3 = new Vector3();
      for (let off: number = -far; off <= far; off += 1) calm.addScaledVector(ownAt(row + off, column), Math.exp(-0.5 * ((off * RUN.step) / spread) ** 2));
      ownAt(row, column).lerp(calm.normalize(), share).normalize().toArray(normals, at);
    }
  }
  return { ...part, normals };
}

function plainRun(skin: BareLeg, side: LegSide, plan: RunPlan): ClothPart {
  const { top, last, end, floor = RUN.ankle, fold = 0, around, along, material } = plan;
  const { sides: columns } = RUN;
  const leg: BareLeg = legOn(skin, side);
  const footless: boolean = floor > RUN.ankle;
  const heights: readonly number[] = [...(fold > 0 ? [top] : []), ...sharedRows(top - fold, floor).slice(0, footless ? undefined : -1)];
  const furthest: number = Math.max(...Array.from({ length: columns }, (_: unknown, column: number): number => end(turnAt(column, columns))));
  const onFoot: readonly number[] = footless ? [] : footRows(furthest);
  const strips: readonly (readonly Vector3[])[] = Array.from({ length: columns }, (_: unknown, column: number): readonly Vector3[] => {
    const turn: number = turnAt(column, columns);
    return [
      ...heights.map((height: number): Vector3 => legPoint(leg, turn, height, plan)),
      ...onFoot.map((section: number): Vector3 => footPoint(last, Math.min(section, end(turn)), turn)),
    ];
  });
  const part: ClothPart = emptyPart(material);
  const runs: readonly (readonly number[])[] = strips.map((strip: readonly Vector3[]): readonly number[] => {
    let run: number = 0;
    return strip.map((at: Vector3, row: number): number => {
      run += row === 0 ? 0 : at.distanceTo(need(strip[row - 1], 'row'));
      return run;
    });
  });
  const count: number = need(strips[0], 'strip').length;
  for (let row: number = 0; row < count; row += 1) {
    for (let column: number = 0; column <= columns; column += 1) {
      const strip: number = column % columns;
      addVertex(part, need(need(strips[strip], 'strip')[row], 'row'), new Vector3(0, 1, 0), (column * around) / columns, need(need(runs[strip], 'run')[row], 'row') * along);
    }
  }
  for (let row: number = 0; row + 1 < count; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      const at: number = row * (columns + 1) + column;
      const under: number = at + columns + 1;
      part.indices.push(at, under, at + 1, at + 1, under, under + 1);
    }
  }
  const made: ClothPart = softened(part);
  return side === 'left' ? made : mirrored(made);
}

export function legRun(skin: BareLeg, side: LegSide, plan: RunPlan): ClothPart {
  return calmed(plainRun(skin, side, plan));
}

function shadedAtKnee(part: ClothPart, normalAt: (at: Vector3) => Vector3): ClothPart {
  const { shaded, settled } = RUN.tuck;
  const normals: number[] = [...part.normals];
  for (let at: number = 0; at < normals.length; at += 3) {
    const share: number = smooth(shaded, settled, part.positions[at + 1] ?? 0);
    if (share === 0) continue;
    const own: Vector3 = new Vector3().fromArray(normals, at);
    own.lerp(normalAt(new Vector3().fromArray(part.positions, at)), share).normalize().toArray(normals, at);
  }
  return { ...part, normals };
}

export function tucked(height: number): number {
  const { lift, from, to, in: inside } = RUN.tuck;
  return mix(lift, inside, smooth(from, to, height));
}

export function bareLeg(skin: BareLeg, side: LegSide, shoe: Pick<RunPlan, 'last' | 'end'>, material: string, normalAt: (at: Vector3) => Vector3): ClothPart {
  return calmed(shadedAtKnee(plainRun(skin, side, { ...RUN.bare, ...shoe, lift: tucked, material }), normalAt));
}

export function legShares(onThigh: (at: Vector3) => Shares, onShin: (at: Vector3) => Shares): (at: Vector3) => Shares {
  const { hem, over, bends } = RUN;
  return (at: Vector3): Shares => {
    if (at.y > hem) return onThigh(at);
    const share: number = smooth(bends, hem, at.y);
    return share === 0 ? onShin(at) : blended(onShin(at), onThigh(at.clone().setY(hem + over)), share);
  };
}
