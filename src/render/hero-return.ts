import { knockTime } from '../../sim/world/movement.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import type { WakePose } from './wake-pose.ts';

export const HERO_RETURN = {
  hold: 0.2,
  span: 0.95,
  knee: 0.34,
  bow: 0.36,
} as const;

export interface HeroReturn {
  begin(): void;
  poseOf(hero: PlayerState, dt: number): WakePose | null;
}

function busy(hero: PlayerState): boolean {
  return !hero.alive || hero.moving || hero.action !== null || knockTime(hero) > 0;
}

export function returnPose(age: number): WakePose | null {
  const at: number = Math.min(1, Math.max(0, (age - HERO_RETURN.hold) / HERO_RETURN.span));
  if (at >= 1) return null;
  const up: number = at * at * (3 - 2 * at);
  return { share: HERO_RETURN.knee + (1 - HERO_RETURN.knee) * up, standing: false, turn: 0, dip: HERO_RETURN.bow * (1 - up) * (1 - up), breath: 0 };
}

export function createHeroReturn(): HeroReturn {
  let age: number | null = null;
  return {
    begin(): void {
      age = 0;
    },
    poseOf(hero: PlayerState, dt: number): WakePose | null {
      if (age === null) return null;
      const pose: WakePose | null = busy(hero) ? null : returnPose(age);
      age = pose === null ? null : age + dt;
      return pose;
    },
  };
}
