import { bookOf } from '../../sim/content/story.ts';
import type { BookDef, EarlyShore, ZoneVoid } from '../../sim/content/story-types.ts';
import { baseOf } from '../../sim/items.ts';
import { allHold } from '../../sim/world/conditions.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';

export function bookIn(world: World, item: ItemInstance): BookDef | null {
  return bookOf(world.content, baseOf(world.content, item));
}

function interruptedFind(world: World, item: ItemInstance): boolean {
  const rules: ZoneVoid | null = world.zone.void;
  const early: EarlyShore | null = rules?.shore?.early ?? null;
  if (rules === null || early === null || world.zone.id !== world.content.world.opening || !allHold(world, early.when)) return false;
  for (const { find } of rules.encounters) {
    if (find.type !== 'item' || find.item !== item.base || find.walkPast === undefined) continue;
    const taken: [string, string][] = Object.entries(find.sets);
    if (taken.length > 0 && taken.every(([key, value]: [string, string]): boolean => world.player.flags[key] === value)) return true;
  }
  return false;
}

export function knownBooks(world: World): Set<number> {
  const seen: Set<number> = new Set<number>();
  for (const item of world.player.inventory) {
    if (item !== null && bookIn(world, item) !== null && !interruptedFind(world, item)) seen.add(item.uid);
  }
  return seen;
}

export function noticeBooks(world: World, seen: Set<number>, veiled: boolean, readBook: (item: ItemInstance) => boolean): Set<number> {
  if (world.wake !== null || veiled) return seen;
  const now: Set<number> = new Set<number>();
  for (const item of world.player.inventory) {
    if (item === null || bookIn(world, item) === null) continue;
    if (seen.has(item.uid) || readBook(item)) now.add(item.uid);
  }
  return now;
}
