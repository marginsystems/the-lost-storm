import type { SkillDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { MonsterState } from '../../sim/world/types.ts';
import { heft } from './effect-kit.ts';
import { FIGHT_LIGHT, type StrikeSpot, strikeSpot } from './fight-light.ts';
import type { Mote, Shed, Source } from './hit-matter.ts';
import { shed } from './hit-matter.ts';

export const SLAM_MATTER = {
  heavyBody: 1.15,
  height: 0.12,
  roll: 13,
  rollFrom: 0.3,
  crack: 1.15,
  crackBody: 0.4,
  crackWait: 0.01,
  run: [{ share: 0.42, size: 0.8 }, { share: 0.72, size: 0.62 }, { share: 0.95, size: 0.45 }],
} as const;

const ROCKS: Shed = { kind: 'streak', count: 11, colors: [0x55524f, 0x3b3a3d, 0x7c766e], speed: { from: 1.6, to: 5.4 }, lift: { from: 2.6, to: 7 }, life: { from: 0.45, to: 0.85 }, size: { from: 0.03, to: 0.085 }, spread: 2.2, stretch: 0.008, gravity: 18, drag: 0.9, glow: 0.7, cover: 0.96 };

const GRAVEL: Shed = { ...ROCKS, count: 12, speed: { from: 2.4, to: 7 }, lift: { from: 1, to: 4 }, life: { from: 0.3, to: 0.55 }, size: { from: 0.014, to: 0.032 }, spread: 1.7 };

const ROLL: Shed = { kind: 'puff', count: 1, colors: [0x77716a, 0x5c5853, 0x8a8279], speed: { from: 3, to: 5.6 }, lift: { from: 0.05, to: 0.35 }, life: { from: 0.5, to: 0.95 }, size: { from: 0.34, to: 0.62 }, spread: 0.2, stretch: 0, gravity: -0.12, drag: 4.6, glow: 0.34, cover: 0.4 };

const PLUME: Shed = { ...ROLL, count: 4, speed: { from: 0.3, to: 1.3 }, lift: { from: 1.1, to: 2.4 }, life: { from: 0.45, to: 0.8 }, size: { from: 0.3, to: 0.5 }, spread: Math.PI, drag: 3.4 };

export interface FloorCrack {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly wait: number;
}

export interface Slam {
  readonly x: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly weight: number;
  readonly cracks: readonly FloorCrack[];
}

function cracksOf(skill: SkillDef, radius: number, at: ReadonlyVec2, origin: ReadonlyVec2, direction: ReadonlyVec2): FloorCrack[] {
  const first: FloorCrack = { x: at.x, z: at.z, radius, wait: SLAM_MATTER.crackWait };
  const { delivery } = skill;
  if (delivery.type !== 'area' || delivery.length <= 0) return [first];
  const along = ({ share, size }: { readonly share: number; readonly size: number }): FloorCrack => {
    const far: number = delivery.range + delivery.length * share;
    return { x: origin.x + direction.x * far, z: origin.z + direction.z * far, radius: radius * size, wait: delivery.duration * share };
  };
  return [first, ...SLAM_MATTER.run.map(along)];
}

export function slamOf(striker: Pick<MonsterState, 'def'>, skill: SkillDef, origin: ReadonlyVec2, direction: ReadonlyVec2): Slam | null {
  const weight: number = heft(skill.shake);
  const { ahead, height }: StrikeSpot = strikeSpot(skill);
  const { scale } = striker.def;
  if (skill.vfx.punch === null || scale < SLAM_MATTER.heavyBody || height > FIGHT_LIGHT.strikeHeight) return null;
  const at: ReadonlyVec2 = { x: origin.x + direction.x * ahead, z: origin.z + direction.z * ahead };
  return { x: at.x, z: at.z, dirX: direction.x, dirZ: direction.z, weight, cracks: cracksOf(skill, SLAM_MATTER.crack + (scale - 1) * SLAM_MATTER.crackBody, at, origin, direction) };
}

export function slamMotes(slam: Slam, density: number, random: () => number): Mote[] {
  const from: Source = { x: slam.x, y: SLAM_MATTER.height, z: slam.z, dirX: slam.dirX, dirZ: slam.dirZ, weight: slam.weight, crit: false };
  const around: number = Math.max(1, Math.round(SLAM_MATTER.roll * density));
  const start: number = random() * Math.PI * 2;
  const rolling: Mote[] = Array.from({ length: around }, (_none: unknown, index: number): Mote[] => {
    const angle: number = start + ((index + random() * 0.6) / around) * Math.PI * 2;
    const dirX: number = Math.sin(angle);
    const dirZ: number = Math.cos(angle);
    return shed(ROLL, { ...from, x: slam.x + dirX * SLAM_MATTER.rollFrom, z: slam.z + dirZ * SLAM_MATTER.rollFrom, dirX, dirZ, weight: 0 }, 1, random);
  }).flat();
  return [...[ROCKS, GRAVEL, PLUME].flatMap((look: Shed): Mote[] => shed(look, from, density, random)), ...rolling];
}
