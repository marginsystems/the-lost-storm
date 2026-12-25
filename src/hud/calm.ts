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

export function fighting(world: World): boolean {
  for (const monster of world.monsters) if (monster.alive && monster.aggro && distance(monster.pos, world.player.pos) <= CALM.range) return true;
  return false;
}

export function standingStill(world: World): boolean {
  return world.wake === null && world.player.gait === 0 && !fighting(world);
}

export function pressed(world: World): boolean {
  return world.dialogue !== null || fighting(world);
}

export function createCalmWatch(busy: (world: World) => boolean = pressed): CalmWatch {
  let rested: number = CALM.restSeconds;
  return {
    step(world: World, dt: number): boolean {
      rested = busy(world) ? 0 : Math.min(CALM.restSeconds, rested + dt);
      return rested >= CALM.restSeconds;
    },
  };
}
