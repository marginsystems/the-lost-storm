import { distance } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';

export const CALM = {
  range: 18,
  restSeconds: 1.1,
  stillMs: 1000,
  unseenMs: 250,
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

export function createStillWatch(still: () => boolean, now: () => number): (ms: number) => boolean {
  let since: number | null = null;
  let seen: number = 0;
  return (ms: number): boolean => {
    const at: number = now();
    if (!still() || at - seen > CALM.unseenMs) since = null;
    seen = at;
    if (!still()) return false;
    since ??= at;
    return at - since >= ms;
  };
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
