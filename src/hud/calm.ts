import { distance } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';

export const CALM = {
  range: 18,
  restSeconds: 1.1,
  underFireClass: 'under-fire',
} as const;

export interface CalmWatch {
  step(world: World, dt: number): boolean;
}

export function pressed(world: World): boolean {
  if (world.dialogue !== null) return true;
  for (const monster of world.monsters) if (monster.alive && monster.aggro && distance(monster.pos, world.player.pos) <= CALM.range) return true;
  return false;
}

export function createCalmWatch(): CalmWatch {
  let rested: number = CALM.restSeconds;
  return {
    step(world: World, dt: number): boolean {
      rested = pressed(world) ? 0 : Math.min(CALM.restSeconds, rested + dt);
      return rested >= CALM.restSeconds;
    },
  };
}
