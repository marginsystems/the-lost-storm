import type { ItemBaseDef } from '../../sim/content/types.ts';
import { baseOf, rarityOf } from '../../sim/items.ts';
import type { GroundItem, ItemInstance, World, WorldEvent } from '../../sim/world/types.ts';
import { setPicture } from './item-picture.ts';
import type { FlightPoint } from './reward-flight.ts';
import { flyReward } from './reward-flight.ts';

export interface TakenItem {
  readonly ground: GroundItem;
  readonly item: ItemInstance;
}

export function takenItems(events: readonly WorldEvent[], hero: number): readonly TakenItem[] {
  return events.flatMap((event: WorldEvent): TakenItem[] => (event.type === 'pickup' && event.hero === hero && event.ground.content.kind === 'item' ? [{ ground: event.ground, item: event.ground.content.item }] : []));
}

export function flyPickups(events: readonly WorldEvent[], world: World, placeOf: (ground: GroundItem) => FlightPoint | null, imageOf: (item: ItemInstance) => string | null): void {
  for (const { ground, item } of takenItems(events, world.player.id)) {
    const from: FlightPoint | null = placeOf(ground);
    if (from === null) continue;
    const base: ItemBaseDef | null = baseOf(world.content, item);
    flyReward({ from, to: 'inventory', tint: rarityOf(world.content, item).color, look: 'item', dress: (face: HTMLElement): void => setPicture(face, imageOf(item), base) });
  }
}
