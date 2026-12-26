import { Color, OctahedronGeometry, Vector3 } from 'three';
import type { ArmourMaterial } from '../sim/content/types.ts';
import { radians, smooth, type ClothPart, type Soup } from './mage-cloth-shape.ts';
import { carved, placedOn, stud } from './mage-notions.ts';
import { girthOf, mix, need, reachOn, sheet, steps, type Field, type Grid, type Spot } from './mage-tailor.ts';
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
  opening: [[0, 1446], [14, 1463], [39, 1509], [47, 1501], [57, 1435], [73, 1362], [90, 1341],
    [107, 1362], [124, 1438], [138, 1505], [151, 1512], [180, 1472]],
  lower: 1239, turn: 180, centre: 1384,
  stone: { height: 34, width: 21, deep: 12 },
  plate: { lower: 1305, side: 38, ridge: 10, crown: 18, lift: 13, blade: 4 },
  straps: { segments: 39, width: 40, welts: 2.6, end: 53, start: 90, height: 1375, slope: 143 },
} as const;
const METALS = {
  gilt: ['trim', '#efc47d'], old: ['trim', '#ab6934'], pale: ['steel', '#bad1da'], blue: ['steel', '#6e8da9'],
  dusk: ['steel', '#344e65'], dark: ['steel', '#192938'], lining: ['lining', '#1e3444'], mail: ['links', '#8e9fac'],
  cord: ['strap', '#39232a'], saddle: ['strap', '#8d4930'], russet: ['strap', '#693626'], gem: ['jewel', '#49ebf2'],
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

function edgeOf(band: Strip, offset: number, width: number, height: number, bottom: boolean = false): Strip {
  const at: Trace = bottom ? band.low : band.high;
  return {
    ...band, down: 2,
    high: (a: number): number => at(a) + offset + width / 2,
    low: (a: number): number => at(a) + offset - width / 2,
    height: (a: number, v: number): number => band.height(a, bottom ? 1 : 0) + height + Math.sin(Math.PI * v),
  };
}

function rivet(on: Layout, a: number, y: number, lift: number, radius: number, finishMetal: Finish): Ornament {
  const at: Vector3 = on(a, y, lift);
  const normal = new Vector3(Math.sin(radians(a)), 0, Math.cos(radians(a)));
  return finish(stud(finishMetal[0], { at, normal }, radius * MM, radius * MM * 0.64), finishMetal, at);
}

function seal(on: Layout, a: number, y: number, lift: number, scale: number): Ornament[] {
  const { width, height, deep } = FIT.stone;
  const normal = new Vector3(Math.sin(radians(a)), 0, Math.cos(radians(a)));
  const spot: Spot = { at: on(a, y, lift), normal };
  const gem = (metal: Finish, size: number, offset: number): Ornament => {
    const body = new OctahedronGeometry(size * MM * scale).scale(width, height, deep);
    const frame = placedOn(spot, new Vector3(0, 1, 0), offset * MM * scale);
    const cut = carved(body, metal[0], frame);
    const facets = body.getAttribute('normal');
    const normals: number[] = [];
    for (let i: number = 0; i < facets.count; i += 1) normals.push(...new Vector3().fromBufferAttribute(facets, i).transformDirection(frame).toArray());
    return finish({ ...cut, normals }, metal, spot.at);
  };
  return [gem(METALS.old, 1.26, -4), gem(METALS.gilt, 1.12, 1), gem(METALS.dark, 0.91, 5), gem(METALS.gem, 0.75, 9)];
}

const GATE = {
  flights: [
    [[3, 5, 8], [12, 25, 24], [29, 75, 8], [32, 92, 2]],
    [[5, -7, 5], [17, 9, 16], [36, 49, 31], [46, 81, 2]],
    [[5, -19, 4], [15, -7, 13], [26, 6, 17], [34, 23, 1]],
  ],
  quill: [[0.6, -60, 1], [11, -27, 15], [32, -1, 2]],
} as const;
const RIDGE = {
  flights: [
    [[5, 6, 13], [18, 17, 17], [34, 51, 18], [47, 86, 1]],
    [[7, -12, 9], [21, -8, 14], [33, 18, 13], [44, 50, 1]],
    [[5, -26, 5], [14, -33, 12], [28, -15, 9], [37, 10, 1]],
  ],
  quill: [[0.6, -72, 1], [8, -53, 11], [13, -35, 1]],
  facets: 12, height: 4.2, count: 2, shadow: 3, depth: 8,
} as const;

type Feather = readonly (readonly [angle: number, middle: number, width: number])[];

function feathers(on: Layout, back: boolean, lift: Trace, gate: boolean): Ornament[] {
  const parts: Ornament[] = [];
  const centre: number = back ? FIT.turn : 0;
  const mid: number = FIT.centre + (back ? 12 : 0);
  const pattern = gate ? GATE : RIDGE;
  const spread: number = back ? 1.06 : 1;
  for (const side of [-1, 1]) {
    const feather = (cut: Feather, material: Finish): void => {
      const curve = (k: number): Trace => {
        const line: readonly Row[] = cut.map(([a, h, w]): Row => [a, h + k * w]);
        return (angle: number): number => mid + heightAt(line, (angle - centre) * side / spread);
      };
      const wing: Strip = {
        from: centre + side * spread * need(cut[0], 'root')[0], to: centre + side * spread * need(cut.at(-1), 'tip')[0],
        across: RIDGE.facets, down: RIDGE.count, high: curve(0.5), low: curve(-0.5), sink: FIT.inset,
        height: (a: number, v: number): number => lift(a) + RIDGE.height + RIDGE.height * Math.sin(v * Math.PI),
      };
      parts.push(strip(on, METALS.dark, {
        ...wing, high: curve(0.75), low: curve(-0.81), height: (a: number): number => lift(a) + RIDGE.shadow,
      }), strip(on, material, wing));
    };
    for (const [index, curve] of pattern.flights.entries()) feather(curve, index === 1 ? METALS.pale : METALS.gilt);
    feather(pattern.quill, gate ? METALS.pale : METALS.old);
  }
  parts.push(...seal(on, centre, mid, lift(centre) + RIDGE.depth, back ? 0.92 : 1));
  return parts;
}

function wrap(high: Trace, low: Trace, height: Lift, down: number = FIT.depth): Strip {
  return { from: -FIT.turn, to: FIT.turn, across: FIT.round, down, high, low, height, sink: FIT.inset, loop: true };
}

function opening(a: number): number {
  return heightAt(FIT.opening, Math.abs(a));
}

function sides(a: number): number {
  return Math.abs(Math.sin(radians(a)));
}

function keel(a: number): number {
  return Math.max(0, 1 - sides(a) * 1.26);
}

function swept(a: number): number {
  return 1342 + 39 * Math.min(1, sides(a) * 1.42) - 58 * smooth(0.65, 1, sides(a));
}

function cuirass(on: Layout, gate: boolean): Ornament[] {
  const p = FIT.plate;
  const rise: Trace = (a: number): number => p.lower + p.side * Math.min(sides(a) * 1.26, 0.78);
  const high: Trace = (a: number): number => p.lift + p.ridge * keel(a) ** 3 + p.blade * Math.max(0, 1 - sides(a) * 8);
  const body = wrap(opening, rise, (a: number, v: number): number => high(a) + p.crown * 0.35 * Math.sin(Math.PI * v) * (1 - sides(a)));
  const parts: Ornament[] = [];
  for (const layer of [0, 1]) {
    const lower: Trace = (a: number): number => FIT.lower + layer * 31 + (8 + 17 * layer) * sides(a);
    const lame: Strip = wrap((a: number): number => lower(a) + 64, lower, (a: number, v: number): number =>
      5 + layer * 3 + v * 3 + (layer + 1) * 2 * keel(a), 6);
    parts.push(strip(on, layer === 0 ? METALS.dark : METALS.dusk, lame), strip(on, METALS.old, edgeOf(lame, 3, 4, 1, true)));
  }
  parts.push(strip(on, METALS.blue, body));
  parts.push(strip(on, METALS.dark, edgeOf(body, -10, 24, 0.8)));
  parts.push(strip(on, METALS.gilt, edgeOf(body, -5, 8, 3)));
  parts.push(strip(on, METALS.pale, edgeOf(body, -20, 3, 2)));
  parts.push(strip(on, METALS.dark, edgeOf(body, 8, 19, 1, true)));
  parts.push(strip(on, METALS.gilt, edgeOf(body, 3, 6, 3, true)));
  for (const a of [12, 23, 34, 46, 60, 78, 100, 120, 143, 160, 173]) {
    for (const side of [-1, 1]) parts.push(rivet(on, a * side, rise(a) + 13, high(a) + 2, 3.1, METALS.pale));
  }
  const crest: Trace = (a: number): number => high(a) + p.crown * 0.32 * (1 - sides(a));
  return [...parts, ...feathers(on, false, crest, gate), ...feathers(on, true, crest, gate)];
}

function baldric(on: Layout, rear: boolean, lift: number, light: boolean): Ornament[] {
  const { segments, width, end, start, height, slope, welts } = FIT.straps;
  const turn: number = rear ? FIT.turn : 0;
  const sign: number = rear ? -1 : 1;
  const centre: Trace = (a: number): number => height + slope * Math.sin(radians((a - turn) * sign)) + 34 * smooth(0.45, 1, -Math.sin(radians((a - turn) * sign)));
  const strap: Strip = {
    from: turn - sign * start, to: turn + sign * end, across: segments, down: 4, sink: FIT.inset,
    high: (a: number): number => centre(a) + width / 2, low: (a: number): number => centre(a) - width / 2,
    height: (_a: number, v: number): number => lift + Math.sin(v * Math.PI) * 1.4,
  };
  const parts = [
    strip(on, light ? METALS.saddle : METALS.cord, strap),
    strip(on, METALS.old, edgeOf(strap, -4, welts, 1)),
    strip(on, METALS.old, edgeOf(strap, 4, welts, 1, true)),
  ];
  for (const mark of [-55, -45, -35, -25, -15, -5, 5, 14, 41, 48]) {
    const a: number = turn + mark * sign;
    parts.push(rivet(on, a, centre(a), lift + 0.9, 3.4, METALS.gilt));
  }
  const anchor: number = turn + 27 * sign;
  parts.push(...seal(on, anchor, centre(anchor), lift + 3, 0.74));
  return parts;
}

function hauberk(on: Layout): Ornament[] {
  const chain = wrap(opening, (): number => FIT.lower, (): number => 6);
  const yoke = wrap(opening, (a: number): number => opening(a) - 42 - 16 * (1 - sides(a)), (): number => 11, 6);
  const parts = [
    strip(on, METALS.mail, chain), strip(on, METALS.cord, yoke),
    strip(on, METALS.old, edgeOf(yoke, 4, 7, 2, true)),
    strip(on, METALS.pale, edgeOf(yoke, -4, 6, 2)),
    strip(on, METALS.cord, edgeOf(chain, 5, 16, 1, true)),
  ];
  for (const a of [-167, -154, -136, -88, -55, -39, -24, -12, 0, 12, 24, 39, 55, 88, 136, 154, 167, 180]) {
    parts.push(rivet(on, a, yoke.low(a) + 15, 11, 4.1, METALS.pale));
  }
  return [...parts, ...baldric(on, false, 17, true), ...baldric(on, true, 17, true)];
}

function jack(on: Layout): Ornament[] {
  const base = wrap(opening, (): number => FIT.lower, (): number => 5);
  const parts = [strip(on, METALS.russet, base)];
  for (const k of [0, 1, 2]) {
    const fold = wrap(k === 2 ? opening : (a: number): number => swept(a) + 43 * (k - 1),
      (a: number): number => swept(a) + 43 * (k - 2), (_a: number, v: number): number => 7 + v * 5, k === 2 ? 10 : 4);
    parts.push(strip(on, k === 2 ? METALS.saddle : METALS.russet, fold));
    parts.push(strip(on, METALS.cord, edgeOf(fold, 4, 7, 0.6, true)), strip(on, METALS.old, edgeOf(fold, 8, 2.2, 0.9, true)));
    for (const a of [17, 38, 64, 87, 115, 144, 164]) {
      for (const side of [-1, 1]) parts.push(rivet(on, a * side, fold.low(a) + 16, 10.4, 3.6, METALS.gilt));
    }
  }
  return [...parts, ...baldric(on, false, 16, false), ...baldric(on, true, 16, false)];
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

const TASSETS = {
  survey: { ...SURVEY, low: 0.976, high: 1.185 }, span: [[17, 79], [83, 125], [129, 175]],
  start: 1135, end: 992, layers: 3, drop: 42, kick: 18, turn: 16, fall: 12,
  width: 12, height: 4, fold: 3, detail: 4.2,
} as const;

export function tassets(soup: Soup): Ornament[] {
  const pattern = TASSETS;
  const on = layout(soup, pattern.survey);
  const parts: Ornament[] = [];
  for (const side of [-1, 1]) {
    for (const [left, right] of pattern.span) {
      const scoop: Trace = (a: number): number => Math.abs((a * side - left) / (right - left) * 2 - 1);
      const tip: Trace = (a: number): number => pattern.end + pattern.kick * scoop(a) + pattern.turn * sides(a);
      for (let layer: number = 0; layer < pattern.layers; layer += 1) {
        const lip: Trace = (a: number): number => tip(a) + layer * pattern.drop;
        const skirt: Strip = {
          from: side * left, to: side * right, across: pattern.width, down: pattern.height, sink: FIT.inset,
          high: layer === pattern.layers - 1 ? (): number => pattern.start : (a: number): number => lip(a) + pattern.drop + pattern.fall,
          low: lip, height: (a: number, v: number): number => 6 + layer * pattern.fold + v * 2 + (1 - scoop(a)) * pattern.fold,
        };
        parts.push(strip(on, layer === 1 ? METALS.dusk : METALS.blue, skirt));
        parts.push(strip(on, layer === 1 ? METALS.pale : METALS.gilt, edgeOf(skirt, 3, pattern.detail, 1, true)));
        for (const mark of [left + 6, right - 6]) {
          const a: number = mark * side;
          parts.push(rivet(on, a, lip(a) + pattern.fall, skirt.height(a, 0.8) + 1, 3.5, METALS.old));
        }
      }
    }
  }
  return parts;
}

const HELM = {
  blank: [[1510, 111, 135], [1650, 113, 136], [1690, 111, 133], [1750, 102, 121], [1800, 92, 111],
    [1815, 88, 107], [1827, 80, 99], [1839, 61, 82], [1849, 33, 49], [1854, 0, 0]],
  height: 1854, centre: 3, rim: 1726, crest: 1764, cap: 1801, steps: 24, crown: 72, roll: 3,
  brow: [[0, 1720], [28, 1740], [53, 1752], [84, 1725], [117, 1698], [154, 1689], [180, 1683]],
  feathers: [[2, 17, 74, 52], [-10, -3, 62, 25]],
  cheeks: [[49, 112], [119, 170]], catch: 0.63, nose: 7,
} as const;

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
  const edge: Trace = (a: number): number => heightAt(HELM.brow, Math.abs(a));
  const band = wrap((): number => HELM.cap, edge, (): number => 5, 7);
  const crown: Grid = steps(HELM.steps).map((v: number): Vector3[] => steps(HELM.crown).map((u: number): Vector3 => {
    const a: number = 360 * u;
    const y: number = mix(HELM.height, HELM.cap - 8, v);
    const flare: number = Math.min(1, v * 6);
    return on(a, y, flare * (HELM.roll + 2 * Math.cos(radians(8 * a))));
  }));
  const cap: Ornament = finish(sheet('steel', { grid: crown, facing: 1 }, FIT.weave), METALS.blue);
  const parts: Ornament[] = [
    cap, strip(on, METALS.dusk, band),
    strip(on, METALS.dark, edgeOf(band, 7, 19, 1, true)),
    strip(on, METALS.gilt, edgeOf(band, 3, 6, 3, true)),
    strip(on, METALS.old, edgeOf(band, -1, 9, 2)),
    strip(on, METALS.pale, edgeOf(band, -7, 3, 2)),
  ];
  for (const side of [-1, 1]) {
    for (const [left, right] of HELM.cheeks) {
      const cheek: Strip = {
        from: side * left, to: side * right, across: 12, down: 6,
        low: (a: number): number => 1586 + (left === 49 ? 24 : 0) * Math.cos(radians(a * 3)),
        high: (a: number): number => edge(a) + 2,
        height: (a: number, v: number): number => 2 + 5 * Math.sin(Math.PI * (Math.abs(a) - left) / (right - left)) + v * 2,
        sink: -10,
      };
      parts.push(strip(on, METALS.dusk, cheek), strip(on, METALS.old, edgeOf(cheek, 5, 6, 1, true)));
      for (const a of [left + 9, right - 9]) {
        parts.push(rivet(on, side * a, cheek.low(side * a) + 18, 6, 4.5, METALS.gilt));
      }
    }
    if (ornate) {
      for (const [root, shoulder, to, tip] of HELM.feathers) {
        const vane: Trace = (a: number): number => HELM.crest + heightAt([[4, root], [24, shoulder], [to, tip]], Math.abs(a));
        const width: Trace = (a: number): number => 9 * (1 - smooth(28, to, Math.abs(a)));
        const wing: Strip = {
          from: side * 4, to: side * to, across: 19, down: 3, sink: 2,
          high: (a: number): number => vane(a) + width(a), low: (a: number): number => vane(a) - width(a),
          height: (_a: number, v: number): number => 8 + Math.sin(v * Math.PI) * 5,
        };
        parts.push(strip(on, root > 0 ? METALS.gilt : METALS.pale, wing));
      }
    }
    for (const mark of [18, 36, 57, 78, 103, 123, 146, 165]) parts.push(rivet(on, side * mark, edge(mark) + 13, 5, 3.4, METALS.pale));
  }
  const nasal: Strip = {
    from: -HELM.nose, to: HELM.nose, across: 6, down: 12, sink: -7, high: (): number => HELM.crest,
    low: (a: number): number => 1552 + 27 * Math.abs(a) / HELM.nose,
    height: (a: number): number => 4 + 5 * (1 - Math.abs(a) / HELM.nose),
  };
  parts.push(strip(on, METALS.blue, nasal));
  for (const y of [1590, 1643, 1693]) parts.push(rivet(on, 0, y, 8, 4, METALS.gilt));
  if (ornate) parts.push(...seal(on, 0, HELM.crest, 12, HELM.catch));
  return parts;
}

export function helmCrest(ornate: boolean): Ornament[] {
  const top = new Vector3(0, HELM.cap * MM, 0);
  const parts: Ornament[] = [];
  for (const piece of headBand(greatHelm(), ornate)) parts.push({ cut: piece.cut, color: piece.color, pin: top });
  return parts;
}
