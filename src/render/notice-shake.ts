import type { Mote, Shed, Source } from './hit-matter.ts';
import { shed } from './hit-matter.ts';
import type { NoticeBeat } from './notice-beats.ts';
import type { Matter } from './struck-matter.ts';
import { STORM_MATTER } from './struck-matter.ts';

export const NOTICE_SHAKE = {
  shoulders: 1.42,
  mouth: 1.46,
  ahead: 0.36,
  most: 16,
} as const;

const RAIN: Shed = { kind: 'streak', count: 16, colors: [0x8fa3b8, 0x6f8296, 0xc4d2e0], speed: { from: 1.4, to: 4.2 }, lift: { from: 0.5, to: 2.6 }, life: { from: 0.16, to: 0.36 }, size: { from: 0.003, to: 0.006 }, spread: 2.3, stretch: 0.028, gravity: 12, drag: 1.4, glow: 0.38, cover: 0.25 };

const DUST: Shed = { kind: 'puff', count: 3, colors: [0x6d6760, 0x57534f], speed: { from: 0.4, to: 1.2 }, lift: { from: 0.1, to: 0.5 }, life: { from: 0.35, to: 0.65 }, size: { from: 0.1, to: 0.2 }, spread: 2.3, stretch: 0, gravity: 0.3, drag: 3, glow: 0.34, cover: 0.2 };

const BREATH: Shed = { kind: 'puff', count: 4, colors: [0x8496aa, 0xa3b2c4], speed: { from: 0.5, to: 1.3 }, lift: { from: 0.02, to: 0.24 }, life: { from: 0.5, to: 0.95 }, size: { from: 0.07, to: 0.14 }, spread: 0.3, stretch: 0, gravity: -0.22, drag: 2.3, glow: 0.5, cover: 0.12 };

function breathes(matter: Matter): boolean {
  return matter === 'flesh' || matter === 'hide' || matter === 'armour';
}

export function shakeMotes({ monster: { pos, def }, from }: NoticeBeat, matter: Matter, wet: boolean, density: number, random: () => number): Mote[] {
  const shoulders: Source = { x: pos.x, y: NOTICE_SHAKE.shoulders * def.scale, z: pos.z, dirX: from.x, dirZ: from.z, weight: 0, crit: false };
  if (matter === 'storm') return STORM_MATTER.slice(1).flatMap((look: Shed): Mote[] => shed(look, shoulders, density, random));
  const shaken: Mote[] = shed(wet ? RAIN : DUST, shoulders, density, random);
  if (!breathes(matter)) return shaken;
  const ahead: number = NOTICE_SHAKE.ahead * def.scale;
  const mouth: Source = { ...shoulders, x: pos.x - from.x * ahead, y: NOTICE_SHAKE.mouth * def.scale, z: pos.z - from.z * ahead, dirX: -from.x, dirZ: -from.z };
  return [...shaken, ...shed(BREATH, mouth, density, random)];
}

const waiting: NoticeBeat[] = [];

export function leaveShake(beat: NoticeBeat): void {
  if (waiting.length < NOTICE_SHAKE.most) waiting.push(beat);
}

export function takeShakes(): NoticeBeat[] {
  return waiting.splice(0);
}
