import { Color, Vector3 } from 'three';
import type { ArmourMaterial } from '../sim/content/types.ts';
import { radians, smooth, type ClothPart, type Soup } from './mage-cloth-shape.ts';
import { piping, stud } from './mage-notions.ts';
import { girthOf, mix, need, reachOn, sheet, steps, type Field, type Grid } from './mage-tailor.ts';
import type { Ornament } from './traveller-regalia.ts';

type Weight = Exclude<ArmourMaterial, 'cloth'>;
type Finish = readonly [surface: string, hue: string];
type Row = readonly [angle: number, height: number];
type Trace = (t: number) => number;
type Lift = (t: number, v: number) => number;
type Layout = (angle: number, height: number, lift: number) => Vector3;

const MM: number = 0.001;
const SURVEY = { low: 1.23, high: 1.52, step: 0.005, angles: 96, middle: -0.046, reach: 0.23, passes: 20 } as const;
const FIT = {
  weave: 3.8, mail: 1.7, round: 80, depth: 15, inset: -1.2,
  opening: [[0, 1457], [12, 1459], [24, 1475], [38, 1509], [46, 1501], [53, 1446], [63, 1396],
    [75, 1362], [90, 1341], [105, 1354], [120, 1408], [138, 1505], [151, 1512], [166, 1483], [180, 1472]],
  lower: 1234, turn: 180, rim: 4, insetRim: 2.3, fold: 1.6, pin: 3.4,
} as const;
const PLATE = {
  front: [-93, 93], back: [89, 271], sweep: 48, overlap: 2.4, base: 5, waist: 1290, tuck: 6, joint: 1305,
  neck: 1457, swell: 1368, fall: 111, dome: 13, ridge: 3, sharp: 4.2, keel: 11, spine: 2,
  top: 1317, point: 45, highPoint: 71, arc: 19, lap: 3.4, waistRows: 9,
  hinge: 86, close: [1302, 1329], shoulder: 36, seat: 17, fastener: 13, sideLap: 1.5,
  fauld: { lames: 3, step: 21, height: 30, lift: 3.8, kick: 3.3, rise: 5, joint: 68, rows: 4, margin: 9 },
} as const;
const CLOTH = {
  mail: 5.2, leather: 5.8, seam: 1.5, edge: 3.3, eyelet: 4.6, depth: 2.6,
  lace: { high: 1434, low: 1251, pitch: 27, rise: 10, radius: 1.7, slack: 1.2 },
  gathering: 3.5, gatherAt: 1268, gatherSpan: 36, gatherCount: 14, back: 132,
} as const;
const TASSETS = {
  survey: { ...SURVEY, low: 0.976, high: 1.185 }, inner: 13, outer: 75,
  top: 1128, bottom: 996, heel: 20, corner: 17, flare: 4, curve: 3, seat: 5, width: 18, rows: 9,
  hangers: [24, 61], half: 3.4, strapTop: 1146, drop: 26, lap: 2, pinInset: 8,
} as const;
const HELM = {
  blank: [[1510, 111, 135], [1650, 113, 136], [1690, 111, 133], [1750, 102, 121], [1800, 92, 111],
    [1815, 88, 107], [1827, 80, 99], [1839, 61, 82], [1849, 33, 49], [1854, 0, 0]],
  height: 1854, centre: 3, crest: 1756, cap: 1801, steps: 24, crown: 72, roll: 3, ridge: 3.2, overlap: 8,
  brow: [[0, 1728], [28, 1740], [49, 1742], [84, 1725], [117, 1698], [154, 1689], [180, 1683]],
  cheeks: [[49, 112], [119, 170]], nose: 7, cheekBottom: 1586, nasalBottom: 1559, taper: 18,
  cheekRise: 24, cheekRows: 6, cheekSteps: 12, cheekCurve: 3, bevel: 4, inset: -7, rivets: [36, 107, 151], seat: 14,
  sharpness: 6, transition: 6, lap: 2, margin: 9, rows: 7, nasalFold: 4.8, nasalPins: [1590, 1738],
} as const;
const METALS = {
  steel: ['steel', '#878781'], lap: ['steel', '#777671'], mail: ['links', '#777671'],
  leather: ['strap', '#4a3628'], welt: ['strap', '#37281f'], thread: ['lining', '#555047'],
} as const;

interface Strip {
  readonly from: number;
  readonly to: number;
  readonly across: number;
  readonly down: number;
  readonly high: Trace;
  readonly low: Trace;
  readonly height: Lift;
  readonly sink: number;
  readonly loop?: boolean;
}

function heightAt(knots: readonly Row[], angle: number): number {
  const next: number = knots.findIndex(([x]: Row): boolean => x >= angle);
  if (next < 0) return need(knots.at(-1), 'last knot')[1];
  const [x, y] = need(knots[next], 'next knot');
  if (next === 0) return y;
  const [px, py] = need(knots[next - 1], 'knot');
  return mix(py, y, (angle - px) / (x - px));
}

function layout(soup: Soup, plan: Field['plan'] = SURVEY): Layout {
  const body: Field = girthOf(soup, plan);
  return (angle: number, height: number, lift: number): Vector3 => {
    const middle: number = reachOn(body, angle, height * MM);
    const radius: number = (middle * 4 + reachOn(body, angle + 4, height * MM) + reachOn(body, angle - 4, height * MM)
      + reachOn(body, angle, (height + 13) * MM) + reachOn(body, angle, (height - 13) * MM)) / 8;
    const theta: number = radians(angle);
    const reach: number = radius + MM * lift;
    return new Vector3(Math.sin(theta) * reach, height * MM, SURVEY.middle + Math.cos(theta) * reach);
  };
}

function finish(cut: ClothPart, [, hue]: Finish, pin?: Vector3): Ornament {
  return { cut, color: new Color(hue), ...(pin === undefined ? {} : { pin }) };
}

function strip(on: Layout, metal: Finish, band: Strip): Ornament {
  const us: readonly number[] = band.loop === true ? steps(band.across) : [0, ...steps(band.across), 1];
  const vs: readonly number[] = [0, ...steps(band.down), 1];
  const grid: Grid = vs.map((v: number, row: number): Vector3[] => us.map((u: number, column: number): Vector3 => {
    const edge: boolean = row === 0 || row === vs.length - 1 || (band.loop !== true && (column === 0 || column === us.length - 1));
    const angle: number = mix(band.from, band.to, u);
    const y: number = mix(band.high(angle), band.low(angle), v);
    return on(angle, y, edge ? band.sink : band.height(angle, v));
  }));
  const weave: number = metal === METALS.mail ? FIT.mail : FIT.weave;
  return finish(sheet(metal[0], { grid, facing: band.to > band.from ? 1 : -1 }, weave), metal);
}

function foldedEdge(band: Strip, bottom: boolean = false): Strip {
  const at: Trace = bottom ? band.low : band.high;
  const offset: number = bottom ? FIT.insetRim : -FIT.insetRim;
  return {
    ...band, down: 3, sink: 0,
    high: (a: number): number => at(a) + offset + FIT.rim / 2,
    low: (a: number): number => at(a) + offset - FIT.rim / 2,
    height: (a: number, v: number): number => band.height(a, bottom ? 1 : 0) + FIT.fold * Math.sin(Math.PI * v),
  };
}

function rivet(on: Layout, a: number, y: number, lift: number, radius: number = FIT.pin): Ornament {
  const at: Vector3 = on(a, y, lift);
  const normal = new Vector3(Math.sin(radians(a)), 0, Math.cos(radians(a)));
  return finish(stud('steel', { at, normal }, radius * MM, radius * MM * 0.64), METALS.lap, at);
}

function wrap(high: Trace, low: Trace, height: Lift, down: number = FIT.depth): Strip {
  return { from: -FIT.turn, to: FIT.turn, across: FIT.round, down, high, low, height, sink: FIT.inset, loop: true };
}

function opening(a: number): number {
  return heightAt(FIT.opening, a > FIT.turn ? FIT.turn * 2 - a : Math.abs(a));
}

function sides(a: number): number {
  return Math.abs(Math.sin(radians(a)));
}

function shell(gate: boolean): Lift {
  const p = PLATE;
  return (a: number, y: number): number => {
    const front: number = Math.max(0, Math.cos(radians(a)));
    const depth: number = Math.max(0, 1 - ((y - p.swell) / p.fall) ** 2);
    const taper: number = smooth(p.waist, p.swell, y) * (1 - smooth(p.swell, p.neck, y));
    const ridge: number = Math.max(0, 1 - sides(a) * p.keel) * (gate ? p.sharp : p.ridge);
    const swell: number = front === 0 ? p.spine * (1 - sides(a)) : p.dome * front ** 2;
    return p.base + depth * swell + front * taper * ridge;
  };
}

function fauld(on: Layout): Ornament[] {
  const f = PLATE.fauld;
  const parts: Ornament[] = [];
  for (let layer: number = 0; layer < f.lames; layer += 1) {
    const lip: Trace = (a: number): number => FIT.lower + f.step * layer + f.rise * sides(a) ** 2;
    const lame = wrap((a: number): number => lip(a) + f.height, lip, (_a: number, v: number): number => f.lift + v * f.kick, f.rows);
    parts.push(strip(on, layer === 0 ? METALS.lap : METALS.steel, lame));
    if (layer === 0) parts.push(strip(on, METALS.lap, foldedEdge(lame, true)));
    for (const a of [-f.joint, f.joint]) parts.push(rivet(on, a, lip(a) + f.margin, lame.height(a, 1 - f.margin / f.height)));
  }
  return parts;
}

function cuirass(on: Layout, gate: boolean): Ornament[] {
  const p = PLATE;
  const contour = shell(gate);
  const waist: Trace = (a: number): number => p.waist + p.tuck * sides(a) ** 2;
  const parts: Ornament[] = fauld(on);
  for (const [from, to] of [p.back, p.front]) {
    const front: boolean = from < 0;
    const step: number = front ? p.overlap : 0;
    const top: Trace = (a: number): number => p.top + (front
      ? (gate ? p.highPoint : p.point) * (1 - sides(a)) ** 2
      : p.arc * Math.cos(radians(a)) ** 2);
    const body: Strip = {
      from, to, across: p.sweep, down: FIT.depth, high: opening, low: (): number => p.joint,
      height: (a: number, v: number): number => contour(a, mix(opening(a), p.joint, v)) + step, sink: FIT.inset,
    };
    const plackart: Strip = {
      ...body, from: from - p.sideLap, to: to + p.sideLap, high: top, low: waist, down: p.waistRows,
      height: (a: number, v: number): number => contour(a, mix(top(a), waist(a), v)) + step + p.lap,
    };
    parts.push(strip(on, METALS.steel, body), strip(on, METALS.steel, foldedEdge(body)), strip(on, METALS.lap, plackart));
    if (front) {
      const y: number = top(0) - p.fastener;
      parts.push(rivet(on, 0, y, contour(0, y) + step + p.lap));
    }
  }
  for (const side of [-1, 1]) {
    const a: number = p.shoulder * side;
    const seat: number = opening(a) - p.seat;
    parts.push(rivet(on, a, seat, contour(a, seat) + p.overlap));
    for (const y of p.close) {
      const lift: number = p.overlap + (y < p.top ? p.lap : 0);
      parts.push(rivet(on, side * p.hinge, y, contour(side * p.hinge, y) + lift));
    }
  }
  return parts;
}

function hauberk(on: Layout): Ornament[] {
  const c = CLOTH;
  const chain = wrap(opening, (): number => FIT.lower, (a: number, v: number): number => {
    const y: number = mix(opening(a), FIT.lower, v);
    const gather: number = Math.max(0, 1 - Math.abs(y - c.gatherAt) / c.gatherSpan);
    return c.mail + c.gathering * gather * (1 + Math.cos(radians(a * c.gatherCount))) / 2;
  });
  return [strip(on, METALS.mail, chain), strip(on, METALS.leather, foldedEdge(chain))];
}

function jack(on: Layout): Ornament[] {
  const c = CLOTH;
  const coat = wrap(opening, (): number => FIT.lower, (): number => c.leather);
  const parts = [strip(on, METALS.leather, coat), strip(on, METALS.welt, foldedEdge(coat)), strip(on, METALS.welt, foldedEdge(coat, true))];
  const facing: Strip = {
    from: -c.edge, to: c.edge, across: 4, down: FIT.depth, high: opening, low: coat.low,
    height: (): number => c.leather + c.seam, sink: 0,
  };
  parts.push(strip(on, METALS.welt, facing));
  for (const a of [-c.back, c.back, -c.edge, c.edge]) {
    const run: Vector3[] = steps(FIT.depth).map((v: number): Vector3 => on(a, mix(opening(a), FIT.lower, v), c.leather));
    parts.push(finish(piping('strap', run, c.seam * MM), METALS.welt));
  }
  const l = c.lace;
  for (let y: number = l.low; y < l.high; y += l.pitch) {
    const lace: Vector3[] = steps(4).map((u: number): Vector3 =>
      on(mix(-c.eyelet, c.eyelet, u), y + u * l.rise, c.leather + (c.depth + l.slack * u) * Math.sin(u * Math.PI)));
    parts.push(finish(piping('lining', lace, l.radius * MM), METALS.thread));
  }
  return parts;
}

export function cuirassOf(soup: Soup, kind: Weight, gate: boolean = false): Ornament[] {
  const on = layout(soup);
  switch (kind) {
    case 'leather': return jack(on);
    case 'mail': return hauberk(on);
    case 'plate': return cuirass(on, gate);
    default: throw new Error('Unknown armour weight');
  }
}

export function tassets(soup: Soup): Ornament[] {
  const p = TASSETS;
  const on = layout(soup, p.survey);
  const parts: Ornament[] = [];
  for (const side of [-1, 1]) {
    const distance: Trace = (a: number): number => Math.abs((Math.abs(a) - p.inner) / (p.outer - p.inner) * 2 - 1);
    const panel: Strip = {
      from: side * p.inner, to: side * p.outer, across: p.width, down: p.rows, sink: FIT.inset,
      high: (): number => p.top,
      low: (a: number): number => p.bottom + p.corner * distance(a) ** 4 + p.heel * sides(a) ** 2,
      height: (a: number, v: number): number => p.seat + p.flare * v + p.curve * (1 - distance(a) ** 2),
    };
    parts.push(strip(on, METALS.steel, panel), strip(on, METALS.lap, foldedEdge(panel, true)));
    for (const mark of p.hangers) {
      const a: number = side * mark;
      const hanger: Strip = {
        from: a - p.half, to: a + p.half, across: 3, down: 4,
        high: (): number => p.strapTop, low: (): number => p.top - p.drop, sink: 0,
        height: (angle: number): number => panel.height(angle, 0) + p.lap,
      };
      parts.push(strip(on, METALS.leather, hanger), rivet(on, a, hanger.low(a) + p.pinInset, hanger.height(a, 1)));
    }
  }
  return parts;
}

function greatHelm(): Layout {
  const widths: Row[] = HELM.blank.map(([y, x]): Row => [y, x]);
  const depths: Row[] = HELM.blank.map(([y, , z]): Row => [y, z]);
  return (a: number, y: number, lift: number): Vector3 => {
    const sin: number = Math.sin(radians(a));
    const cos: number = Math.cos(radians(a));
    const x: number = heightAt(widths, y);
    const z: number = heightAt(depths, y);
    const r: number = x > 0 && z > 0 ? 1 / Math.hypot(sin / x, cos / z) + lift : 0;
    return new Vector3(r * sin, y, r * cos + HELM.centre).multiplyScalar(MM);
  };
}

function headBand(on: Layout, ornate: boolean): Ornament[] {
  const h = HELM;
  const edge: Trace = (a: number): number => heightAt(h.brow, Math.abs(a));
  const keel: Trace = (a: number): number => ornate ? h.ridge * Math.max(0, 1 - h.sharpness * sides(a)) : 0;
  const band = wrap((): number => h.cap, edge, (a: number): number => h.bevel + keel(a), h.rows);
  const crown: Grid = steps(h.steps).map((v: number): Vector3[] => steps(h.crown).map((u: number): Vector3 => {
    const a: number = FIT.turn * 2 * u;
    const y: number = mix(h.height, h.cap - h.overlap, v);
    return on(a, y, Math.min(1, v * h.transition) * (h.roll + keel(a)));
  }));
  const parts: Ornament[] = [
    finish(sheet('steel', { grid: crown, facing: 1 }, FIT.weave), METALS.steel),
    strip(on, METALS.steel, band), strip(on, METALS.lap, foldedEdge(band, true)),
  ];
  for (const side of [-1, 1]) {
    for (const [left, right] of h.cheeks) {
      const cheek: Strip = {
        from: side * left, to: side * right, across: h.cheekSteps, down: h.cheekRows,
        low: (a: number): number => h.cheekBottom + (left === h.cheeks[0][0] ? h.cheekRise : 0) * Math.cos(radians(a * h.cheekCurve)),
        high: (a: number): number => edge(a) + h.lap,
        height: (a: number): number => h.roll + h.bevel * Math.sin(Math.PI * (Math.abs(a) - left) / (right - left)),
        sink: h.inset,
      };
      const pin: number = side * (left + h.margin);
      parts.push(strip(on, METALS.steel, cheek), rivet(on, pin, cheek.low(pin) + h.seat, cheek.height(pin, 1)));
    }
    for (const mark of h.rivets) parts.push(rivet(on, side * mark, h.cap - h.seat, band.height(mark, 0)));
  }
  const nasal: Strip = {
    from: -h.nose, to: h.nose, across: h.cheekRows, down: h.cheekSteps, sink: h.inset, high: (): number => h.crest,
    low: (a: number): number => h.nasalBottom + h.taper * Math.abs(a) / h.nose,
    height: (a: number): number => h.bevel + keel(a) + h.nasalFold * (1 - Math.abs(a) / h.nose),
  };
  parts.push(strip(on, METALS.lap, nasal));
  for (const y of h.nasalPins) parts.push(rivet(on, 0, y, nasal.height(0, 0)));
  return parts;
}

export function helmCrest(ornate: boolean): Ornament[] {
  const top = new Vector3(0, HELM.cap * MM, 0);
  const parts: Ornament[] = [];
  for (const piece of headBand(greatHelm(), ornate)) parts.push({ cut: piece.cut, color: piece.color, pin: top });
  return parts;
}
