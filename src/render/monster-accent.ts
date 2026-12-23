import type { Object3D } from 'three';
import { Color } from 'three';
import type { MonsterState } from '../../sim/world/types.ts';
import { crustSurgeOf } from './body-crust.ts';
import type { RankRim } from './rank-look.ts';
import type { ShadeMotion } from './shadow-shade.ts';
import { stepShade } from './shadow-shade.ts';

export const MONSTER_ACCENT = {
  windupSurge: 1.4,
  windupRim: 0.4,
  curve: 2,
  releaseHold: 0.12,
  deathFade: 0.8,
  noticeSpan: 0.22,
  noticeShare: 0.7,
} as const;

export type AccentMonster = Pick<MonsterState, 'alive' | 'deadTime' | 'action'>;

export interface AccentMotion {
  readonly share: ShadeMotion;
  readonly life: ShadeMotion;
  alert: number;
}

function smooth(t: number): number {
  const clamped: number = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export function windupShare(monster: AccentMonster): number {
  const action = monster.action;
  if (!monster.alive || action === null) return 0;
  switch (action.phase) {
    case 'windup':
      return action.windup > 0 ? Math.pow(smooth(1 - action.timeLeft / action.windup), MONSTER_ACCENT.curve) : 1;
    case 'recovery':
      return action.recovery > 0 ? 1 - smooth((action.recovery - action.timeLeft) / MONSTER_ACCENT.releaseHold) : 0;
    case 'channel':
      return 0;
  }
  return 0;
}

export function bodyLife(monster: AccentMonster): number {
  return monster.alive ? 1 : 1 - smooth(monster.deadTime / MONSTER_ACCENT.deathFade);
}

export function restingAccent(): AccentMotion {
  return { share: { value: 0, speed: 0 }, life: { value: 1, speed: 0 }, alert: 0 };
}

export function stepAccent(motion: AccentMotion, monster: AccentMonster, dt: number): void {
  const noticing: number = monster.alive && motion.alert > 0 ? MONSTER_ACCENT.noticeShare : 0;
  motion.alert = Math.max(0, motion.alert - dt);
  stepShade(motion.share, Math.max(windupShare(monster), noticing), dt);
  stepShade(motion.life, bodyLife(monster), dt);
}

export function shownSurge(motion: AccentMotion): number {
  return motion.life.value * (1 + MONSTER_ACCENT.windupSurge * motion.share.value);
}

export function shownRim(motion: AccentMotion): number {
  return MONSTER_ACCENT.windupRim * motion.share.value;
}

export function accentAtRest(motion: AccentMotion): boolean {
  return motion.alert === 0 && motion.share.value === 0 && motion.life.value === 1;
}

export function composeRim(into: Color, ranked: RankRim | null, accent: Color, amount: number): Color {
  into.setRGB(0, 0, 0);
  if (ranked !== null) into.copy(ranked.color).multiplyScalar(ranked.amount);
  if (amount > 0) {
    into.r += accent.r * amount;
    into.g += accent.g * amount;
    into.b += accent.b * amount;
  }
  return into;
}

export interface AccentRig {
  readonly root: Object3D;
  setRankRim(color: Color, amount: number): void;
}

export interface MonsterAccents {
  show(monster: MonsterState, rig: AccentRig, ranked: RankRim | null, dt: number): void;
  rouse(monster: MonsterState): void;
}

export function restAccent(rig: AccentRig, white: Color): void {
  rig.setRankRim(white, 0);
  const surge = crustSurgeOf(rig.root);
  if (surge !== null) surge.value = 1;
}

export function createMonsterAccents(): MonsterAccents {
  const motions: WeakMap<MonsterState, AccentMotion> = new WeakMap<MonsterState, AccentMotion>();
  const colors: Map<string, Color> = new Map<string, Color>();
  const rim: Color = new Color();
  const colorOf = (hex: string): Color => {
    const known: Color | undefined = colors.get(hex);
    if (known !== undefined) return known;
    const made: Color = new Color(hex);
    colors.set(hex, made);
    return made;
  };
  return {
    show(monster: MonsterState, rig: AccentRig, ranked: RankRim | null, dt: number): void {
      const moving: AccentMotion | undefined = motions.get(monster);
      const motion: AccentMotion = moving ?? restingAccent();
      stepAccent(motion, monster, dt);
      const surge = crustSurgeOf(rig.root);
      if (surge !== null) surge.value = shownSurge(motion);
      if (ranked !== null || moving !== undefined || shownRim(motion) > 0) rig.setRankRim(composeRim(rim, ranked, colorOf(monster.def.color), shownRim(motion)), 1);
      if (accentAtRest(motion)) motions.delete(monster);
      else motions.set(monster, motion);
    },
    rouse(monster: MonsterState): void {
      const motion: AccentMotion = motions.get(monster) ?? restingAccent();
      motion.alert = MONSTER_ACCENT.noticeSpan;
      motions.set(monster, motion);
    },
  };
}
