import type { ItemSlot } from '../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { distance } from '../../sim/math.ts';
import { DIALOGUE } from '../../sim/world/dialogue.ts';
import { stationAt, stationReach } from '../../sim/world/trade.ts';
import type { Station } from '../../sim/world/trade.ts';
import type { Command, ItemInstance, NpcState, World } from '../../sim/world/types.ts';
import type { PointedItems } from './pointed-items.ts';

export type ItemPlace = 'worn' | 'bag' | 'stash' | 'satchel';

export type ItemShown = 'shown' | 'in_stash' | 'in_satchel' | 'missed';

export interface ItemFinderOptions {
  readonly world: () => World;
  readonly pointed: PointedItems | undefined;
  readonly send: (command: Command) => void;
  readonly openBag: () => boolean;
}

export function placeOf(world: World, uid: number): ItemPlace | null {
  const holds = (items: readonly (ItemInstance | null)[]): boolean => items.some((item: ItemInstance | null): boolean => item?.uid === uid);
  if (holds(ITEM_SLOTS.map((slot: ItemSlot): ItemInstance | null => world.player.equipped[slot]))) return 'worn';
  if (holds(world.player.inventory)) return 'bag';
  if (holds(world.stash)) return 'stash';
  return holds(world.satchel) ? 'satchel' : null;
}

export function stashInReach(world: World): Command | null {
  const index: number = world.zone.props.findIndex((_: unknown, prop: number): boolean => {
    const station: Station | null = stationAt(world, prop);
    return station !== null && station.service === 'stash' && distance(world.player.pos, station.placed) <= stationReach(world, station);
  });
  return index < 0 ? null : { type: 'use', prop: index };
}

export function porterInReach(world: World): Command | null {
  const porter: NpcState | undefined = world.npcs.find((npc: NpcState): boolean => npc.def.service === 'porter' && distance(world.player.pos, npc.pos) <= DIALOGUE.reach);
  return porter === undefined ? null : { type: 'talk', npcId: porter.id };
}

export function createItemFinder(options: ItemFinderOptions): (uid: number) => ItemShown {
  const { pointed, send } = options;
  const open = (world: World, uid: number, service: 'stash' | 'porter', way: Command | null, told: ItemShown): ItemShown => {
    pointed?.find(uid, false);
    if (world.service?.kind === service) return 'shown';
    if (way === null) return told;
    send(way);
    return 'shown';
  };
  return (uid: number): ItemShown => {
    const world: World = options.world();
    const place: ItemPlace | null = placeOf(world, uid);
    if (place === null) return 'missed';
    if (place === 'stash') return open(world, uid, 'stash', stashInReach(world), 'in_stash');
    if (place === 'satchel') return open(world, uid, 'porter', porterInReach(world), 'in_satchel');
    if (!options.openBag()) return 'missed';
    pointed?.find(uid, place === 'worn');
    return 'shown';
  };
}
