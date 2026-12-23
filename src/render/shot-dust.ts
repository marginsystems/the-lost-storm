import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { Mote, Shed, Source } from './hit-matter.ts';
import { shed } from './hit-matter.ts';
import type { SolidBody } from './shot-bodies.ts';
import type { Landing } from './spent-shots.ts';

export const SHOT_DUST = {
  bow: 1.05,
  height: 1.5,
  snapSize: 0.17,
  snapLife: 0.05,
  snapGlow: 0.8,
  snapColor: 0xe8dcc4,
  clear: 0.12,
  shatter: 1.8,
} as const;

const AIR: Shed = { kind: 'streak', count: 4, colors: [0xcfc6b4, 0x9d958a], speed: { from: 7, to: 14 }, lift: { from: -0.4, to: 0.7 }, life: { from: 0.07, to: 0.15 }, size: { from: 0.006, to: 0.012 }, spread: 0.14, stretch: 0.05, gravity: 0, drag: 5, glow: 0.9, cover: 0 };

const BREATH: Shed = { kind: 'puff', count: 2, colors: [0x7d776c], speed: { from: 1.2, to: 2.8 }, lift: { from: 0.1, to: 0.5 }, life: { from: 0.2, to: 0.34 }, size: { from: 0.06, to: 0.13 }, spread: 0.3, stretch: 0, gravity: -0.2, drag: 4, glow: 0.4, cover: 0.14 };

const CHIPS: Shed = { kind: 'streak', count: 7, colors: [0x8c857a, 0x5f5a52, 0xa79e90], speed: { from: 1.5, to: 5 }, lift: { from: 1.2, to: 4.4 }, life: { from: 0.24, to: 0.48 }, size: { from: 0.018, to: 0.046 }, spread: 1, stretch: 0.012, gravity: 16, drag: 1.2, glow: 0.8, cover: 0.95 };

const GRIT: Shed = { kind: 'puff', count: 3, colors: [0x8f8778, 0x6d675d], speed: { from: 0.5, to: 1.8 }, lift: { from: 0.3, to: 1.1 }, life: { from: 0.3, to: 0.5 }, size: { from: 0.14, to: 0.26 }, spread: 1.2, stretch: 0, gravity: 0.2, drag: 4, glow: 0.42, cover: 0.45 };

const STEEL: Shed = { kind: 'streak', count: 4, colors: [0xfff0c8, 0xffc77a], speed: { from: 3, to: 8 }, lift: { from: 0.6, to: 4 }, life: { from: 0.1, to: 0.22 }, size: { from: 0.012, to: 0.02 }, spread: 1.1, stretch: 0.03, gravity: 14, drag: 3, glow: 3, cover: 0 };

const SHARDS: Shed = { ...CHIPS, colors: [0xcfc5ab, 0xa99e84, 0x8d836c] };

const LANDS: Readonly<Record<SolidBody, readonly Shed[]>> = {
  quarrel: [CHIPS, GRIT, STEEL],
  needle: [CHIPS, GRIT, STEEL],
  thorn: [CHIPS, GRIT],
  stone: [CHIPS, GRIT],
  bone: [SHARDS, GRIT],
};

const BREAKS: ReadonlySet<SolidBody> = new Set<SolidBody>(['stone', 'bone']);

export function looseMotes(origin: ReadonlyVec2, direction: ReadonlyVec2, density: number, random: () => number): Mote[] {
  const from: Source = { x: origin.x + direction.x * SHOT_DUST.bow, y: SHOT_DUST.height, z: origin.z + direction.z * SHOT_DUST.bow, dirX: direction.x, dirZ: direction.z, weight: 0, crit: false };
  const snap: Mote = { kind: 'flash', x: from.x, y: from.y, z: from.z, vx: direction.x, vy: 0, vz: direction.z, life: SHOT_DUST.snapLife, size: SHOT_DUST.snapSize, stretch: 0, gravity: 0, drag: 1, color: SHOT_DUST.snapColor, glow: SHOT_DUST.snapGlow, cover: 0 };
  return [snap, ...[AIR, BREATH].flatMap((look: Shed): Mote[] => shed(look, from, density, random))];
}

export interface ShotLanding {
  readonly body: SolidBody;
  readonly landing: Exclude<Landing, 'body' | 'air'>;
  readonly x: number;
  readonly up: number;
  readonly z: number;
  readonly direction: ReadonlyVec2;
}

export function landingMotes({ body, landing, x, up, z, direction }: ShotLanding, density: number, random: () => number): Mote[] {
  const away: number = landing === 'wall' ? -1 : 1;
  const from: Source = { x: x + direction.x * away * SHOT_DUST.clear, y: landing === 'wall' ? up : SHOT_DUST.clear, z: z + direction.z * away * SHOT_DUST.clear, dirX: direction.x * away, dirZ: direction.z * away, weight: 0, crit: false };
  return LANDS[body].flatMap((look: Shed): Mote[] => shed(look, from, density * (BREAKS.has(body) ? SHOT_DUST.shatter : 1), random));
}
