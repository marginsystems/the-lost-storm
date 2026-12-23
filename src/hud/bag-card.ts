import { isUnidentified } from '../../sim/identify.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import type { BagAction } from './trade-actions.ts';
import { bagAction, offeredItem } from './trade-actions.ts';

export type CardVerb = 'sell' | 'equip' | 'use' | 'drop';

export function cardVerbs(world: World, inventoryIndex: number): readonly CardVerb[] {
  const item: ItemInstance | null = world.player.inventory[inventoryIndex] ?? null;
  if (item === null) return [];
  const main: BagAction = bagAction(world, inventoryIndex, 'click');
  const wear: CardVerb = main.kind === 'send' && main.command.type === 'use_item' ? 'use' : 'equip';
  if (offeredItem(world, item.uid) !== null) return isUnidentified(item) ? ['sell'] : ['sell', wear];
  const other: BagAction = bagAction(world, inventoryIndex, 'right');
  return other.kind === 'send' && other.command.type === 'drop' ? [wear, 'drop'] : [wear];
}

export interface Buying {
  readonly price: number;
  readonly gold: number;
  readonly room: boolean;
}

export type BuyRefusal = 'gold' | 'room';

export function buyRefusal(buying: Buying): BuyRefusal | null {
  if (buying.price > buying.gold) return 'gold';
  return buying.room ? null : 'room';
}
