import type { ServiceKind } from '../../sim/content/trade-types.ts';
import { identifyCost, isUnidentified } from '../../sim/identify.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import type { BagAction } from './trade-actions.ts';
import { bagAction, offeredItem } from './trade-actions.ts';

export type CardVerb = 'sell' | 'equip' | 'use' | 'drop' | 'identify';

export interface CardVerbs {
  readonly main: CardVerb | null;
  readonly other: CardVerb | null;
}

const ONE_TAP: ReadonlySet<ServiceKind> = new Set<ServiceKind>(['stash', 'auction']);

export function tapReads(world: World): boolean {
  return world.service === null || !ONE_TAP.has(world.service.kind);
}

export function identifyShort(world: World, item: ItemInstance): number {
  return Math.max(0, identifyCost(world.content, item) - world.player.gold);
}

export function cardVerbs(world: World, inventoryIndex: number): CardVerbs {
  const item: ItemInstance | null = world.player.inventory[inventoryIndex] ?? null;
  if (item === null) return { main: null, other: null };
  const pressed: BagAction = bagAction(world, inventoryIndex, 'click');
  const wear: CardVerb | null = isUnidentified(item) ? (world.service?.kind === 'identify' ? 'identify' : null) : pressed.kind === 'send' && pressed.command.type === 'use_item' ? 'use' : 'equip';
  if (offeredItem(world, item.uid) !== null) return { main: 'sell', other: wear };
  const held: BagAction = bagAction(world, inventoryIndex, 'right');
  return { main: wear, other: held.kind === 'send' && held.command.type === 'drop' ? 'drop' : null };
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
