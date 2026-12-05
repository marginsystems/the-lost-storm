import type { AreaWade } from '../content/shape-types.ts';
import { standsIn } from './areas.ts';
import { sameSide } from './heroes.ts';
import type { Actor, World } from './types.ts';

export function wadeOf(world: World, actor: Actor): AreaWade | null {
  let deepest: AreaWade | null = null;
  for (const area of world.areas) {
    const delivery = area.skill.delivery;
    if (delivery.type !== 'area' || delivery.wade === undefined || sameSide(world, area.offence, actor) || !standsIn(world, area, actor)) continue;
    if (deepest === null || delivery.wade.slow > deepest.slow) deepest = delivery.wade;
  }
  return deepest;
}

export function wadePace(world: World, actor: Actor): number {
  return 1 - (wadeOf(world, actor)?.slow ?? 0);
}
