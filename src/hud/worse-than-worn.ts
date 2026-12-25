import { isUnidentified } from '../../sim/identify.ts';
import { slotOf } from '../../sim/items.ts';
import type { ItemSlot } from '../../sim/content/types.ts';
import { heldGroup } from '../../sim/weapons.ts';
import { buysBack } from '../../sim/world/trade.ts';
import type { Equipment, ItemInstance, World } from '../../sim/world/types.ts';
import type { BetterMarks } from './better-marks.ts';
import type { JunkRarity } from './trade-actions.ts';

const WORSE_RARITIES: ReadonlySet<string> = new Set<string>(['common', 'magic'] satisfies JunkRarity[]);

export type Weighed = Pick<BetterMarks, 'has' | 'knows'>;

function hasWornPeer(world: World, item: ItemInstance): boolean {
  const worn: Equipment = world.player.equipped;
  const slot: ItemSlot | null = slotOf(world.content, item);
  if (slot === null || worn[slot] === null) return false;
  return heldGroup(world.content, { ...worn, [slot]: item }) === heldGroup(world.content, worn);
}

export function mightBeWorse(world: World, item: ItemInstance): boolean {
  return WORSE_RARITIES.has(item.rarity) && item.pendingTicket === undefined && !isUnidentified(item) && buysBack(world, item) && hasWornPeer(world, item);
}

export function worseCandidates(world: World): readonly ItemInstance[] {
  if (world.service?.kind !== 'vendor') return [];
  return world.player.inventory.filter((item: ItemInstance | null): item is ItemInstance => item !== null && mightBeWorse(world, item));
}

export function worseUids(world: World, noBetter: Weighed): readonly number[] {
  const held: readonly number[] = worseCandidates(world).map((item: ItemInstance): number => item.uid);
  return held.every((uid: number): boolean => noBetter.knows(uid)) ? held.filter((uid: number): boolean => noBetter.has(uid)) : [];
}
