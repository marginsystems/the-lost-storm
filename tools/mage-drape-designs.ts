import { Vector2, Vector3 } from 'three';
import { DRAPE_CHAINS, type DrapeChain } from './mage-drape-rig.ts';
import { binding, DRAPE_SHAPE, facing, girthOf, jewel, lined, outermost, radians, smooth, within, type ClothPart, type ClothPoint, type Edge, type Girth, type GirthPlan, type SheetPlan, type Soup, type Surface } from './mage-drape-shape.ts';

const CUT = {
  waist: 0.935,
  belt: [0.944, 0.908],
  beltClear: 0.0065,
  beltDip: 0.01,
  skirt: [0.905, 0.82],
  coatTop: 1.215,
  capeTop: 1.2,
  neck: new Vector3(0, 0, -0.026),
  neckReach: 0.05,
  shoulderTop: 1.31,
  mantleFrom: 1,
  mantleReach: 0.26,
  mantleGrain: 0.004,
  mantleSteps: 16,
  mantleClear: 0.0105,
  mantleSwing: 0.016,
  mantleOver: 0.0045,
  mantleLift: 0.008,
  mantlePasses: 14,
  beltOver: 0.0025,
  beltBlend: 12,
  claspAt: 0.62,
  claspSides: [0.012, 0.988],
} as const;

const SLEEVE = { from: 0.02, to: 0.86, rays: 24, rows: 12, reach: 0.064, least: 0.036, clear: 0.005, flare: 0.013, flareFrom: 0.45, passes: 3 } as const;

const BORDER = { belt: 0.0055, mantle: 0.0075, coat: 0.0085, sleeve: 0.013, dress: 0.0105, cape: 0.0115, royal: 0.019 } as const;

const COVER = { coat: 0.0075, front: 0.006, dress: 0.011, cape: 0.008 } as const;

interface Setting {
  readonly lift: number;
  readonly wide: number;
  readonly tall: number;
  readonly deep: number;
}

interface Mount {
  readonly metal: Setting;
  readonly stone: Setting;
}

const BUCKLE: Mount = { metal: { lift: 0.0025, wide: 0.024, tall: 0.03, deep: 0.01 }, stone: { lift: 0.0065, wide: 0.013, tall: 0.016, deep: 0.008 } };
const CLASP: Mount = { metal: { lift: 0.003, wide: 0.014, tall: 0.017, deep: 0.006 }, stone: { lift: 0.0062, wide: 0.007, tall: 0.009, deep: 0.005 } };

interface Fall {
  readonly level: number;
  readonly forward: number;
  readonly side: number;
}

const CAPELET_FALL: Fall = { level: 0.105, forward: 0.02, side: 0.075 };
const MANTLE_FALL: Fall = { level: 0.1, forward: 0.015, side: 0.085 };

interface Hem {
  readonly low: number;
  readonly rise: number;
  readonly curve: number;
}

const MATERIAL = { cloth: 'drape', lining: 'drape_lining', belt: 'drape_belt', trim: 'drape_trim', metal: 'drape_metal', stone: 'drape_stone' } as const;

export interface Wearer {
  readonly torso: Soup;
  readonly arms: Soup;
  readonly whole: Soup;
  readonly shoulder: Vector3;
  readonly elbow: Vector3;
}

export interface Hung {
  readonly chains: readonly DrapeChain[];
  readonly parts: readonly ClothPart[];
}

export interface Garment {
  readonly piece: string;
  readonly sheets: readonly Hung[];
}

interface Side {
  readonly at: number;
  readonly opens: number;
}

interface PanelPlan {
  readonly from: Side;
  readonly to: Side;
  readonly top: number;
  readonly hem: (across: number) => number;
  readonly clear: number;
  readonly flare: number;
  readonly folds: number;
  readonly depth: number;
  readonly ease: number;
}

interface Laid {
  readonly girth: Girth;
  readonly clear: number;
  readonly from: number;
  readonly top: number;
}

const FRONT: readonly DrapeChain[] = DRAPE_CHAINS.filter((chain: DrapeChain): boolean => chain.degrees === 0);
const AROUND: readonly DrapeChain[] = DRAPE_CHAINS.filter((chain: DrapeChain): boolean => chain.degrees !== 0);
const HANGING: readonly Edge[] = ['left', 'right', 'hem'];

function arch(across: number): number {
  return Math.abs(across * 2 - 1);
}

function pointed({ low, rise, curve }: Hem): (across: number) => number {
  return (across: number): number => low + rise * arch(across) ** curve;
}

function fallOf({ level, forward, side }: Fall): (turn: number) => number {
  return (turn: number): number => level - forward * Math.cos(turn) + side * Math.sin(turn) ** 2;
}

function mounted(at: Vector3, out: Vector3, mount: Mount, stone: boolean): readonly ClothPart[] {
  const up: Vector3 = new Vector3(0, 1, 0);
  const set = ({ lift, wide, tall, deep }: Setting, material: string): ClothPart => jewel(at.clone().addScaledVector(out, lift), out, up, wide, tall, deep, material);
  return [set(mount.metal, MATERIAL.metal), ...(stone ? [set(mount.stone, MATERIAL.stone)] : [])];
}

function bound(plan: SheetPlan, edges: readonly Edge[], width: number, cloth: string = MATERIAL.cloth): readonly ClothPart[] {
  return [...lined(plan, cloth, MATERIAL.lining), ...edges.map((edge: Edge): ClothPart => binding(plan, edge, width, MATERIAL.trim))];
}

function mirrored(surface: Surface): Surface {
  return (across: number, down: number): ClothPoint => {
    const { at, degrees } = surface(1 - across, down);
    return { at: new Vector3(-at.x, at.y, at.z), degrees: 360 - degrees };
  };
}

function panel(girth: Girth, plan: PanelPlan): Surface {
  return (across: number, down: number): ClothPoint => {
    const hem: number = plan.hem(across);
    const height: number = plan.top + (hem - plan.top) * down;
    const loose: number = Math.min(1, Math.max(0, (CUT.waist - height) / (CUT.waist - hem)));
    const from: number = plan.from.at + plan.from.opens * loose;
    const to: number = plan.to.at + plan.to.opens * loose;
    const degrees: number = from + (to - from) * across;
    const fold: number = plan.depth * loose * Math.cos(across * plan.folds * Math.PI * 2);
    const over: number = plan.ease * smooth(CUT.skirt[0], CUT.skirt[1], height);
    const out: number = girth(degrees, height) + plan.clear + over + plan.flare * loose ** 1.25 + fold;
    const turn: number = radians(degrees);
    return { at: new Vector3(Math.sin(turn) * out, height, DRAPE_SHAPE.centre + Math.cos(turn) * out), degrees };
  };
}

function girdle(waist: Girth, under: Laid): SheetPlan {
  const [top, bottom] = CUT.belt;
  const surface: Surface = (across: number, down: number): ClothPoint => {
    const degrees: number = across * 360;
    const turn: number = radians(degrees);
    const height: number = top + (bottom - top) * down - CUT.beltDip * Math.cos(turn);
    const around = (girth: Girth): number => Math.max(girth(degrees, height), girth(degrees, height + 0.01));
    const bare: number = around(waist);
    const covered: number = smooth(under.from - CUT.beltBlend, under.from, Math.min(degrees, 360 - degrees));
    const over: number = Math.max(0, around(under.girth) + under.clear + CUT.beltOver - bare);
    const out: number = bare + over * covered + CUT.beltClear;
    return { at: new Vector3(Math.sin(turn) * out, height, DRAPE_SHAPE.centre + Math.cos(turn) * out), degrees };
  };
  return { surface, columns: 60, rows: 3 };
}

function belt(waist: Girth, under: Laid, stone: boolean): Hung {
  const plan: SheetPlan = girdle(waist, under);
  const front: Vector3 = plan.surface(0, 0.5).at;
  const out: Vector3 = facing(plan.surface, 1e-3, 0.5);
  return { chains: [], parts: [...bound(plan, ['top', 'hem'], BORDER.belt, MATERIAL.belt), ...mounted(front, out, BUCKLE, stone)] };
}

type Filled = (reach: number, height: number) => boolean;

function filledAt(top: Soup, turn: number, under: Laid): Filled {
  const { neck, mantleFrom, mantleReach, mantleGrain, mantleOver, shoulderTop } = CUT;
  const clear: number = CUT.mantleClear + CUT.mantleSwing * 2 * Math.max(0, -Math.cos(turn)) * Math.abs(Math.sin(turn));
  const towards: Vector3 = new Vector3(Math.sin(turn), 0, Math.cos(turn));
  const up: Vector3 = new Vector3(0, 1, 0);
  const deep: number = shoulderTop - mantleFrom;
  const tops: readonly number[] = Array.from({ length: Math.ceil(mantleReach / mantleGrain) + 1 }, (_: unknown, index: number): number =>
    mantleFrom + outermost(top, new Vector3(neck.x, mantleFrom, neck.z).addScaledVector(towards, index * mantleGrain), up, deep));
  const sides: readonly number[] = Array.from({ length: Math.ceil(deep / mantleGrain) + 1 }, (_: unknown, index: number): number =>
    outermost(top, new Vector3(neck.x, mantleFrom + index * mantleGrain, neck.z), towards, mantleReach));
  return (reach: number, height: number): boolean => {
    const roof: number = tops[Math.round(reach / mantleGrain)] ?? mantleFrom;
    const wall: number = sides[Math.round((height - mantleFrom) / mantleGrain)] ?? 0;
    if (reach < wall + clear && height < roof + clear) return true;
    const x: number = neck.x + towards.x * reach;
    const z: number = neck.z + towards.z * reach - DRAPE_SHAPE.centre;
    const degrees: number = (Math.atan2(x, z) * 180) / Math.PI;
    if (Math.abs(degrees) < under.from || height > under.top + mantleOver) return false;
    return Math.hypot(x, z) < under.girth(degrees, height) + under.clear + mantleOver;
  };
}

function fallen(filled: Filled, length: number): Vector2[] {
  const { mantleSteps, mantleGrain, neckReach, mantleFrom, shoulderTop } = CUT;
  const at: Vector2 = new Vector2(neckReach, shoulderTop);
  while (at.y > mantleFrom && !filled(at.x, at.y - mantleGrain / 2)) at.y -= mantleGrain / 2;
  const path: Vector2[] = [at];
  const step: number = length / mantleSteps;
  for (let index: number = 1; index <= mantleSteps; index += 1) {
    const from: Vector2 = path[index - 1] ?? at;
    const next: Vector2 = from.clone();
    for (let degrees: number = -90; degrees <= 90; degrees += 3) {
      next.set(from.x + Math.cos(radians(degrees)) * step, from.y + Math.sin(radians(degrees)) * step);
      if (!filled(next.x, next.y)) break;
    }
    path.push(next);
  }
  return path;
}

function mantle(whole: Soup, open: number, under: Laid, lengthAt: (turn: number) => number): SheetPlan {
  const { mantleSteps, mantlePasses, mantleGrain, mantleLift, neck } = CUT;
  const columns: number = 44;
  const pad: number = CUT.mantleReach;
  const top: Soup = within(whole, new Vector3(-pad, CUT.mantleFrom, -pad), new Vector3(pad, CUT.shoulderTop, pad));
  const spread: number = 360 - open * 2;
  const fills: readonly Filled[] = Array.from({ length: columns + 1 }, (_: unknown, column: number): Filled => filledAt(top, radians(open + (spread * column) / columns), under));
  let strips: Vector2[][] = fills.map((filled: Filled, column: number): Vector2[] => fallen(filled, lengthAt(radians(open + (spread * column) / columns))));
  for (let pass: number = 0; pass < mantlePasses; pass += 1) {
    strips = strips.map((strip: Vector2[], column: number): Vector2[] => strip.map((point: Vector2, index: number): Vector2 => {
      const beside: readonly Vector2[] = [strips[column - 1]?.[index], strips[column + 1]?.[index], index === 0 || index === mantleSteps ? undefined : strip[index - 1], index === 0 ? undefined : strip[index + 1]].filter((other: Vector2 | undefined): other is Vector2 => other !== undefined);
      const eased: Vector2 = beside.reduce((sum: Vector2, other: Vector2): Vector2 => sum.addScaledVector(other, 0.5 / beside.length), point.clone().multiplyScalar(0.5));
      const filled: Filled | undefined = fills[column];
      for (let push: number = 0; push < 24 && filled?.(eased.x, eased.y) === true; push += 1) eased.addScalar(mantleGrain / 4);
      return eased;
    }));
  }
  const cell = (column: number, row: number): Vector2 => strips[column]?.[row] ?? new Vector2(CUT.neckReach, CUT.shoulderTop);
  const surface: Surface = (across: number, down: number): ClothPoint => {
    const x: number = Math.min(columns - 1e-6, Math.max(0, across * columns));
    const y: number = Math.min(mantleSteps - 1e-6, Math.max(0, down * mantleSteps));
    const column: number = Math.floor(x);
    const row: number = Math.floor(y);
    const above: Vector2 = cell(column, row).clone().lerp(cell(column + 1, row), x - column);
    const below: Vector2 = cell(column, row + 1).clone().lerp(cell(column + 1, row + 1), x - column);
    const { x: reach, y: height } = above.lerp(below, y - row);
    const degrees: number = open + spread * across;
    const turn: number = radians(degrees);
    const out: number = reach + mantleLift * down ** 2;
    return { at: new Vector3(neck.x + Math.sin(turn) * out, height, neck.z + Math.cos(turn) * out), degrees };
  };
  return { surface, columns, rows: 12 };
}

function collared(wearer: Wearer, open: number, under: Laid, fall: Fall, stone: boolean): Hung {
  const plan: SheetPlan = mantle(wearer.whole, open, under, fallOf(fall));
  const clasps: ClothPart[] = [];
  for (const across of CUT.claspSides) clasps.push(...mounted(plan.surface(across, CUT.claspAt).at, facing(plan.surface, across, CUT.claspAt), CLASP, stone));
  return { chains: [], parts: [...bound(plan, ['left', 'right', 'hem', 'top'], BORDER.mantle), ...clasps] };
}

function sleeve(wearer: Wearer): Surface {
  const { shoulder, elbow } = wearer;
  const down: Vector3 = elbow.clone().sub(shoulder);
  const length: number = down.length();
  down.normalize();
  const forward: Vector3 = new Vector3(0, 0, 1);
  const first: Vector3 = forward.clone().addScaledVector(down, -forward.dot(down)).normalize();
  const second: Vector3 = first.clone().cross(down).normalize();
  const pad: Vector3 = new Vector3(SLEEVE.reach, SLEEVE.reach, SLEEVE.reach);
  const near: Soup = within(wearer.arms, shoulder.clone().min(elbow).sub(pad), shoulder.clone().max(elbow).add(pad));
  const { rays, rows, from, to } = SLEEVE;
  let radii: number[][] = Array.from({ length: rows + 1 }, (_: unknown, row: number): number[] => {
    const origin: Vector3 = shoulder.clone().addScaledVector(down, length * (from + ((to - from) * row) / rows));
    return Array.from({ length: rays }, (_ray: unknown, ray: number): number => {
      const turn: number = (ray / rays) * Math.PI * 2;
      const towards: Vector3 = first.clone().multiplyScalar(Math.cos(turn)).addScaledVector(second, Math.sin(turn));
      return Math.max(SLEEVE.least, outermost(near, origin, towards, SLEEVE.reach));
    });
  });
  for (let pass: number = 0; pass < SLEEVE.passes; pass += 1) radii = radii.map((row: number[]): number[] => row.map((value: number, ray: number): number => Math.max(value, ((row[(ray + rays - 1) % rays] ?? value) + (row[(ray + 1) % rays] ?? value)) / 2)));
  return (across: number, fall: number): ClothPoint => {
    const around: number = across * rays;
    const along: number = Math.min(rows - 1e-6, Math.max(0, fall * rows));
    const ray: number = Math.floor(around);
    const row: number = Math.floor(along);
    const cell = (r: number, c: number): number => radii[r]?.[c % rays] ?? SLEEVE.least;
    const s: number = around - ray;
    const t: number = along - row;
    const fitted: number = (cell(row, ray) * (1 - s) + cell(row, ray + 1) * s) * (1 - t) + (cell(row + 1, ray) * (1 - s) + cell(row + 1, ray + 1) * s) * t;
    const turn: number = across * Math.PI * 2;
    const radius: number = fitted + SLEEVE.clear + SLEEVE.flare * smooth(SLEEVE.flareFrom, 1, fall);
    const at: Vector3 = shoulder.clone().addScaledVector(down, length * (from + (to - from) * fall));
    at.addScaledVector(first, Math.cos(turn) * radius).addScaledVector(second, Math.sin(turn) * radius);
    return { at, degrees: 0 };
  };
}

function hungAll(chains: readonly DrapeChain[], plans: readonly SheetPlan[], edges: readonly Edge[], width: number): Hung {
  return { chains, parts: plans.flatMap((plan: SheetPlan): readonly ClothPart[] => bound(plan, edges, width)) };
}

interface Fit {
  readonly waist: Girth;
  readonly hips: Girth;
  readonly body: Girth;
}

const COAT_TAIL: Omit<PanelPlan, 'hem'> = { from: { at: 62, opens: 24 }, to: { at: 179.5, opens: -4 }, top: CUT.coatTop, clear: COVER.coat, flare: 0.08, folds: 2, depth: 0.007, ease: 0.018 };
const COAT_HEM: Hem = { low: 0.33, rise: 0.12, curve: 1.7 };
const COAT_OPEN: number = 34;

function coat(wearer: Wearer, { waist, body }: Fit): Garment {
  const tail: Surface = panel(body, { ...COAT_TAIL, hem: (across: number): number => COAT_HEM.low + COAT_HEM.rise * (1 - across) ** COAT_HEM.curve });
  const arm: Surface = sleeve(wearer);
  const under: Laid = { girth: body, clear: COVER.coat, from: COAT_TAIL.from.at, top: CUT.coatTop };
  return {
    piece: 'Mage_Coat_Drape',
    sheets: [
      hungAll(AROUND, [tail, mirrored(tail)].map((surface: Surface): SheetPlan => ({ surface, columns: 20, rows: 40 })), HANGING, BORDER.coat),
      hungAll([], [arm, mirrored(arm)].map((surface: Surface): SheetPlan => ({ surface, columns: 22, rows: 10 })), ['hem'], BORDER.sleeve),
      collared(wearer, COAT_OPEN, under, CAPELET_FALL, false),
      belt(waist, under, false),
    ],
  };
}

interface DressCut {
  readonly piece: string;
  readonly half: number;
  readonly front: Hem;
  readonly back: Hem;
  readonly stone: boolean;
}

const DRESS_FRONT = { narrows: 5, top: CUT.waist, clear: COVER.front, flare: 0.032, folds: 1, depth: -0.004, ease: 0.018 } as const;
const DRESS_BACK: Omit<PanelPlan, 'hem'> = { from: { at: 116, opens: -10 }, to: { at: 244, opens: 10 }, top: CUT.waist, clear: COVER.dress, flare: 0.085, folds: 5, depth: 0.0095, ease: 0.018 };
const SURCOAT: DressCut = { piece: 'Mage_Surcoat_Drape', half: 30, front: { low: 0.44, rise: 0.02, curve: 1.3 }, back: { low: 0.4, rise: 0.02, curve: 1.5 }, stone: false };
const BATTLE_DRESS: DressCut = { piece: 'Mage_Battle_Dress_Drape', half: 27, front: { low: 0.34, rise: 0.11, curve: 1.3 }, back: { low: 0.29, rise: 0.11, curve: 1.5 }, stone: true };

function dress({ waist, hips }: Fit, cut: DressCut): Garment {
  const { narrows, ...plain } = DRESS_FRONT;
  const front: SheetPlan = { surface: panel(hips, { ...plain, from: { at: -cut.half, opens: narrows }, to: { at: cut.half, opens: -narrows }, hem: pointed(cut.front) }), columns: 14, rows: 22 };
  const back: SheetPlan = { surface: panel(hips, { ...DRESS_BACK, hem: pointed(cut.back) }), columns: 44, rows: 24 };
  const under: Laid = { girth: hips, clear: COVER.dress, from: DRESS_BACK.from.at, top: CUT.waist };
  return { piece: cut.piece, sheets: [hungAll(FRONT, [front], HANGING, BORDER.dress), hungAll(AROUND, [back], HANGING, BORDER.dress), belt(waist, under, cut.stone)] };
}

interface CapeCut {
  readonly piece: string;
  readonly hem: Hem;
  readonly flare: number;
  readonly border: number;
  readonly stone: boolean;
}

const CAPE_FALL: Omit<PanelPlan, 'hem' | 'flare'> = { from: { at: 116, opens: -18 }, to: { at: 244, opens: 18 }, top: CUT.capeTop, clear: COVER.cape, folds: 6, depth: 0.0125, ease: 0.034 };
const CAPE_OPEN: number = 30;
const CAPE: CapeCut = { piece: 'Mage_Cape_Drape', hem: { low: 0.3, rise: 0.07, curve: 1.6 }, flare: 0.115, border: BORDER.cape, stone: false };
const ROYAL_CAPE: CapeCut = { piece: 'Mage_Royal_Cape_Drape', hem: { low: 0.215, rise: 0.05, curve: 2 }, flare: 0.13, border: BORDER.royal, stone: true };

function cape(wearer: Wearer, { waist, body }: Fit, cut: CapeCut): Garment {
  const fall: SheetPlan = { surface: panel(body, { ...CAPE_FALL, flare: cut.flare, hem: pointed(cut.hem) }), columns: 54, rows: 40 };
  const under: Laid = { girth: body, clear: COVER.cape, from: CAPE_FALL.from.at, top: CUT.capeTop };
  return { piece: cut.piece, sheets: [hungAll(AROUND, [fall], HANGING, cut.border), collared(wearer, CAPE_OPEN, under, MANTLE_FALL, cut.stone), belt(waist, under, cut.stone)] };
}

const GIRTHS: Readonly<Record<keyof Fit, GirthPlan>> = {
  waist: { top: 0.965, floor: 0.88, hanging: 0, bridge: 0 },
  hips: { top: 0.96, floor: 0.74, hanging: 0.95, bridge: 0 },
  body: { top: CUT.coatTop, floor: 0.74, hanging: 0.95, bridge: 0.55 },
};

export function garments(wearer: Wearer): readonly Garment[] {
  const { torso } = wearer;
  const fit: Fit = { waist: girthOf(torso, GIRTHS.waist), hips: girthOf(torso, GIRTHS.hips), body: girthOf(torso, GIRTHS.body) };
  return [coat(wearer, fit), dress(fit, SURCOAT), dress(fit, BATTLE_DRESS), cape(wearer, fit, CAPE), cape(wearer, fit, ROYAL_CAPE)];
}
