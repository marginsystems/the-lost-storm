import { type Matter, STORM_MATTER } from './struck-matter.ts';

export type MoteKind = 'streak' | 'flash' | 'puff';

export interface Mote {
  readonly kind: MoteKind;
  readonly water?: true;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly life: number;
  readonly size: number;
  readonly stretch: number;
  readonly gravity: number;
  readonly drag: number;
  readonly color: number;
  readonly glow: number;
  readonly cover: number;
}

interface Span {
  readonly from: number;
  readonly to: number;
}

export interface Shed {
  readonly kind: 'streak' | 'puff';
  readonly count: number;
  readonly colors: readonly number[];
  readonly speed: Span;
  readonly lift: Span;
  readonly life: Span;
  readonly size: Span;
  readonly jitter?: number;
  readonly spread: number;
  readonly stretch: number;
  readonly gravity: number;
  readonly drag: number;
  readonly glow: number;
  readonly cover: number;
}

export const HIT_MATTER = {
  height: 1.25,
  jitter: 0.16,
  heavyCount: 1.7,
  heavySpeed: 1.35,
  heavySize: 1.25,
  critCount: 1.5,
  flashLife: 0.08,
  flashSize: 0.54,
  flashHeavy: 0.96,
  flashCrit: 1.2,
  flashGlow: 2.1,
  flashAcross: 0.55,
  plateSpan: 0.6,
  plateGlow: 0.42,
  back: 0.25,
  splash: 0.5,
  splashSpread: 1.9,
  splashSpeed: 0.55,
  girthRise: 0.6,
} as const;

const SPARKS: Shed = { kind: 'streak', count: 5, colors: [0xfff0c8, 0xffd08a], speed: { from: 6, to: 13 }, lift: { from: 0.5, to: 5 }, life: { from: 0.12, to: 0.26 }, size: { from: 0.014, to: 0.026 }, spread: 0.9, stretch: 0.03, gravity: 14, drag: 3.2, glow: 3.4, cover: 0 };

const BLOOD: Shed = { kind: 'streak', count: 15, colors: [0x6a0f0c, 0x8a1c14, 0x4c0a09], speed: { from: 3, to: 9 }, lift: { from: 1, to: 5.2 }, life: { from: 0.22, to: 0.46 }, size: { from: 0.018, to: 0.05 }, spread: 0.75, stretch: 0.026, gravity: 17, drag: 1.6, glow: 0.62, cover: 0.92 };

const MIST: Shed = { kind: 'puff', count: 2, colors: [0x5a1412], speed: { from: 1.4, to: 3 }, lift: { from: 0.2, to: 0.9 }, life: { from: 0.26, to: 0.42 }, size: { from: 0.2, to: 0.34 }, spread: 0.6, stretch: 0, gravity: 0.6, drag: 4.5, glow: 0.34, cover: 0.42 };

const PLATE_GLINTS: Shed = { ...SPARKS, count: 13, colors: [0xffdb98, 0xffad4e, 0xd56b24, 0x9d5015], glow: 1.04, jitter: 0.065, size: { from: 0.009, to: 0.017 }, speed: { from: 4.4, to: 10.6 }, lift: { from: -0.35, to: 2.4 }, life: { from: 0.09, to: 0.21 }, spread: 0.64, stretch: 0.022, drag: 4.6 };

const PLATE_BACKSPRAY: Shed = { ...PLATE_GLINTS, count: PLATE_GLINTS.count * HIT_MATTER.splash, glow: 0.7, size: { from: 0.008, to: 0.014 }, speed: { from: 1.4, to: 3.7 }, lift: { from: 0.15, to: 1.4 }, life: { from: 0.06, to: 0.12 }, spread: 0.95 };

const STEEL_CHIPS: Shed = { ...PLATE_BACKSPRAY, glow: 3.1, colors: [0xffe49d, 0xffc474, 0xff9f37], size: { from: 0.01, to: 0.018 }, speed: { from: 4.5, to: 9.1 }, lift: { from: 0.95, to: 4.8 }, life: { from: 0.08, to: 0.165 }, spread: 1.16 };

export const HIT_LOOKS: Readonly<Record<Matter, readonly Shed[]>> = {
  storm: STORM_MATTER,
  flesh: [
    { ...SPARKS, glow: 1.35, size: { from: 0.009, to: 0.017 }, speed: { from: 4.4, to: 8.5 }, lift: { from: 0.4, to: 3.2 }, life: { from: 0.1, to: 0.23 }, stretch: 0.024 },
    { ...BLOOD, size: { from: 0.011, to: 0.029 }, speed: { from: 3, to: 7.2 }, lift: { from: 0.7, to: 3.6 }, stretch: 0.022, cover: 0.72 },
    MIST,
  ],
  hide: [
    { ...SPARKS, count: 3 },
    { ...BLOOD, count: 11 },
    { ...MIST, count: 3, colors: [0x6b5842, 0x4e4032], cover: 0.5, glow: 0.4 },
  ],
  armour: [
    PLATE_GLINTS,
    { ...BLOOD, count: 3, colors: [0x5a5f66, 0x7c8088], size: { from: 0.03, to: 0.055 }, stretch: 0.012 },
  ],
  chitin: [
    { ...SPARKS, count: 3 },
    { ...BLOOD, count: 9, colors: [0x5e4a2c, 0x3f3222, 0x7a6238], size: { from: 0.034, to: 0.075 }, stretch: 0.012, lift: { from: 1.6, to: 6 } },
    { ...BLOOD, count: 5, colors: [0x86a53a, 0x5f7f24], glow: 0.9 },
  ],
  bone: [
    { ...SPARKS, count: 4 },
    { ...BLOOD, count: 10, colors: [0xcfc5ab, 0xa99e84, 0x8d836c], size: { from: 0.03, to: 0.07 }, stretch: 0.012, lift: { from: 1.4, to: 5.6 }, glow: 0.72 },
    { ...MIST, count: 3, colors: [0xb8ad95, 0x8f866f], cover: 0.4, glow: 0.45 },
  ],
};

export interface Source {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly weight: number;
  readonly crit: boolean;
}

export interface Contact {
  readonly x: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly material: Matter;
  readonly weight: number;
  readonly crit: boolean;
  readonly tint: number;
  readonly girth?: number;
  readonly contact?: Pick<Source, 'x' | 'y' | 'z'>;
}

function within(span: Span, random: () => number): number {
  return span.from + (span.to - span.from) * random();
}

function centred(random: () => number): number {
  return random() * 2 - 1;
}

export function shed(look: Shed, at: Source, density: number, random: () => number): Mote[] {
  const heavy: number = Math.min(1, Math.max(0, at.weight));
  const wanted: number = look.count * (1 + (HIT_MATTER.heavyCount - 1) * heavy) * (at.crit ? HIT_MATTER.critCount : 1) * density;
  const heading: number = Math.atan2(at.dirX, at.dirZ);
  const fast: number = 1 + (HIT_MATTER.heavySpeed - 1) * heavy;
  const big: number = 1 + (HIT_MATTER.heavySize - 1) * heavy;
  const jitter: number = look.jitter ?? HIT_MATTER.jitter;
  return Array.from({ length: Math.max(1, Math.round(wanted)) }, (): Mote => {
    const angle: number = heading + centred(random) * look.spread;
    const speed: number = within(look.speed, random) * fast;
    return {
      kind: look.kind,
      x: at.x + centred(random) * jitter,
      y: at.y + centred(random) * jitter * 2,
      z: at.z + centred(random) * jitter,
      vx: Math.sin(angle) * speed,
      vy: within(look.lift, random) * fast,
      vz: Math.cos(angle) * speed,
      life: within(look.life, random),
      size: within(look.size, random) * big,
      stretch: look.stretch,
      gravity: look.gravity,
      drag: look.drag,
      color: look.colors[Math.min(look.colors.length - 1, Math.floor(random() * look.colors.length))] ?? 0xffffff,
      glow: look.glow,
      cover: look.cover,
    };
  });
}

function splashOf(look: Shed, contact: boolean): Shed {
  if (look === PLATE_GLINTS) return contact ? STEEL_CHIPS : PLATE_BACKSPRAY;
  const { count, speed } = look;
  return { ...look, count: count * HIT_MATTER.splash, spread: HIT_MATTER.splashSpread, speed: { from: speed.from * HIT_MATTER.splashSpeed, to: speed.to * HIT_MATTER.splashSpeed } };
}

function woundOf(at: Contact, girth: number = at.girth ?? 0): Pick<Source, 'x' | 'y' | 'z'> {
  if (at.contact !== undefined) return at.contact;
  const back: number = HIT_MATTER.back + girth;
  return { x: at.x - at.dirX * back, y: HIT_MATTER.height + girth * HIT_MATTER.girthRise, z: at.z - at.dirZ * back };
}

export function contactFlash(at: Contact): Mote {
  const heavy: number = Math.min(1, Math.max(0, at.weight));
  const size: number = (HIT_MATTER.flashSize + (HIT_MATTER.flashHeavy - HIT_MATTER.flashSize) * heavy) * (at.crit ? HIT_MATTER.flashCrit : 1);
  const plate: boolean = at.material === 'armour';
  return { kind: 'flash', ...woundOf(at), vx: -at.dirZ, vy: HIT_MATTER.flashAcross, vz: at.dirX, life: HIT_MATTER.flashLife * (1 + heavy * 0.5), size: size * (plate ? HIT_MATTER.plateSpan : 1), stretch: 0, gravity: 0, drag: 1, color: at.tint, glow: HIT_MATTER.flashGlow * (plate ? HIT_MATTER.plateGlow : 1), cover: 0 };
}

export function motesOf(at: Contact, density: number, random: () => number): Mote[] {
  const from: Source = { ...woundOf(at, at.material === 'armour' ? at.girth : 0), dirX: at.dirX, dirZ: at.dirZ, weight: at.weight, crit: at.crit };
  const through: Mote[] = HIT_LOOKS[at.material].flatMap((look: Shed): Mote[] => shed(look, from, density, random));
  if ((at.girth ?? 0) <= 0) return [contactFlash(at), ...through];
  const wound: Source = { ...from, ...woundOf(at), dirX: -at.dirX, dirZ: -at.dirZ };
  return [contactFlash(at), ...through, ...HIT_LOOKS[at.material].flatMap((look: Shed): Mote[] => shed(splashOf(look, at.contact !== undefined), wound, density, random))];
}
