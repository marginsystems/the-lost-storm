import { distance } from '../../sim/math.ts';
import type { ReadonlyVec2, Vec2 } from '../../sim/math.ts';
import type { PlayerState } from '../../sim/world/types.ts';

export const STRIDE = {
  learned: 5,
} as const;

export interface StrideWatch {
  step(pos: ReadonlyVec2, walking: boolean): boolean;
}

export function hasFought(player: Pick<PlayerState, 'level' | 'xp'>): boolean {
  return player.level > 1 || player.xp > 0;
}

export function createStrideWatch(): StrideWatch {
  const last: Vec2 = { x: 0, z: 0 };
  let walked: number = 0;
  let started: boolean = false;
  return {
    step(pos: ReadonlyVec2, walking: boolean): boolean {
      if (started && walking) walked += distance(pos, last);
      last.x = pos.x;
      last.z = pos.z;
      started = true;
      return walked >= STRIDE.learned;
    },
  };
}
