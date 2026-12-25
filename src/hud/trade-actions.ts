import { bookOf } from '../../sim/content/story.ts';
import type { ServiceKind } from '../../sim/content/trade-types.ts';
import { identifyCost, isUnidentified } from '../../sim/identify.ts';
import { baseOf, isStoryItem } from '../../sim/items.ts';
import { buysBack, sellPrice } from '../../sim/world/trade.ts';
import type { Command, ItemInstance, World } from '../../sim/world/types.ts';
import { UNSELLABLE_HINT } from '../auction/auction-model.ts';
import type { Prompt } from './prompts.ts';
import { TAP_TO_SELL, alternate, promptText, use } from './prompts.ts';
import { key, t } from '../../sim/text/translate.ts';

export type InventoryClick = 'click' | 'ctrl' | 'right';

export type BagAction =
  | { readonly kind: 'send'; readonly command: Command }
  | { readonly kind: 'offer'; readonly uid: number }
  | { readonly kind: 'pick' }
  | { readonly kind: 'deny' };

export type InventoryHints = 'equip' | 'stash' | 'read' | 'use';

export function inventoryHints(kind: InventoryHints): readonly Prompt[] {
  switch (kind) {
    case 'equip':
      return [use(t('equip')), alternate(t('drop'))];
    case 'use':
      return [use(t('use')), alternate(t('drop'))];
    case 'stash':
      return [use(t('stash'))];
    case 'read':
      return [use(t('read'))];
  }
  return [];
}

export const IDENTIFY_WORDS = {
  prompt: (price: number): string => t('identify for {price} gold', { price }),
  unworn: key('drop'),
} as const;

export const SALE_WORDS = {
  offer: (price: number): string => t('offer for {price} gold', { price }),
  button: (price: number): string => t('Sell · {price} gold', { price }),
} as const;

export function saleEmptyText(touch: boolean): string {
  return touch ? t(TAP_TO_SELL) : t('Shift-click or right-click bag items to select them');
}

const AUCTION_PICK: string = key('pick to sell');

function serviceOf(world: World): ServiceKind | null {
  return world.service === null ? null : world.service.kind;
}

function send(command: Command): BagAction {
  return { kind: 'send', command };
}

function sellable(world: World, item: ItemInstance): boolean {
  return buysBack(world, item);
}

function usable(world: World, item: ItemInstance): boolean {
  return (baseOf(world.content, item)?.use ?? null) !== null;
}

export function bagAction(world: World, inventoryIndex: number, click: InventoryClick): BagAction {
  const item: ItemInstance | null = world.player.inventory[inventoryIndex] ?? null;
  if (item === null) return { kind: 'deny' };
  const story: boolean = isStoryItem(world.content, item);
  const kind: ServiceKind | null = serviceOf(world);
  if (kind === 'stash') return send({ type: 'trade', action: { type: 'stash', inventoryIndex } });
  if (kind === 'auction') return { kind: 'pick' };
  if (kind === 'identify' && click !== 'right' && isUnidentified(item)) return send({ type: 'trade', action: { type: 'identify', place: 'bag', index: inventoryIndex } });
  if (click !== 'right') return send(usable(world, item) ? { type: 'use_item', inventoryIndex } : { type: 'equip', inventoryIndex });
  if (kind === 'vendor') return sellable(world, item) ? { kind: 'offer', uid: item.uid } : { kind: 'deny' };
  return story ? { kind: 'deny' } : send({ type: 'drop', inventoryIndex });
}

export type BagReceiver = 'auction' | 'stash';

export const RECEIVER_WORDS: Readonly<Record<BagReceiver, string>> = {
  auction: key('Sell'),
  stash: key('Stash'),
};

const RECEIVERS: ReadonlyMap<string, BagReceiver> = new Map<string, BagReceiver>([
  ['auction', 'auction'],
  ['stash', 'stash'],
]);

export function readReceiver(value: string | undefined): BagReceiver | null {
  return value === undefined ? null : (RECEIVERS.get(value) ?? null);
}

export function handOff(world: World, inventoryIndex: number, receiver: BagReceiver, at: number | null): BagAction | null {
  if ((world.player.inventory[inventoryIndex] ?? null) === null) return null;
  const kind: ServiceKind | null = serviceOf(world);
  if (receiver === 'auction') return kind === 'auction' ? { kind: 'pick' } : null;
  if (kind !== 'stash') return null;
  return send({ type: 'trade', action: at === null ? { type: 'stash', inventoryIndex } : { type: 'stash_at', inventoryIndex, index: at } });
}

export function readSlot(value: string | undefined): number | null {
  const slot: number = value === undefined || value === '' ? Number.NaN : Number(value);
  return Number.isInteger(slot) && slot >= 0 ? slot : null;
}

export function offeredItem(world: World, uid: number | null): ItemInstance | null {
  if (uid === null || serviceOf(world) !== 'vendor') return null;
  const item: ItemInstance | null = world.player.inventory.find((held: ItemInstance | null): boolean => held !== null && held.uid === uid) ?? null;
  return item === null || !sellable(world, item) ? null : item;
}

export function saleCommand(world: World, selected: readonly number[]): Command | null {
  const price = (item: ItemInstance): number => sellPrice(world.content, item);
  const offered: readonly ItemInstance[] = selected.map((uid: number): ItemInstance | null => offeredItem(world, uid)).filter((item: ItemInstance | null): item is ItemInstance => item !== null);
  const uids: readonly number[] = offered.toSorted((a: ItemInstance, b: ItemInstance): number => price(a) - price(b)).map((item: ItemInstance): number => item.uid);
  return uids.length === 0 ? null : { type: 'trade', action: { type: 'sell_many', uids } };
}

export type JunkRarity = 'common' | 'magic';

export function junkUids(world: World, rarity: JunkRarity): readonly number[] {
  if (serviceOf(world) !== 'vendor') return [];
  const uids: number[] = [];
  for (const item of world.player.inventory) {
    if (item === null || item.rarity !== rarity || isUnidentified(item) || usable(world, item) || !sellable(world, item)) continue;
    uids.push(item.uid);
  }
  return uids;
}

function wearPrompts(world: World, item: ItemInstance): readonly Prompt[] {
  if (usable(world, item)) return inventoryHints('use');
  return isUnidentified(item) ? [alternate(t(IDENTIFY_WORDS.unworn))] : inventoryHints('equip');
}

function vendorPrompts(world: World, item: ItemInstance): readonly Prompt[] {
  const verbs: readonly Prompt[] = usable(world, item) ? [use(t('use'))] : isUnidentified(item) ? [] : [use(t('equip'))];
  return sellable(world, item) ? [...verbs, alternate(SALE_WORDS.offer(sellPrice(world.content, item)))] : verbs;
}

function identifyPrompts(world: World, item: ItemInstance): readonly Prompt[] {
  return isUnidentified(item) ? [use(IDENTIFY_WORDS.prompt(identifyCost(world.content, item)))] : wearPrompts(world, item);
}

const SERVICE_HINTS: Readonly<Record<ServiceKind, (world: World, item: ItemInstance) => readonly Prompt[]>> = {
  vendor: vendorPrompts,
  stash: (): readonly Prompt[] => inventoryHints('stash'),
  auction: (world: World, item: ItemInstance): readonly Prompt[] => (item.ledger === null || isStoryItem(world.content, item) ? [] : [use(t(AUCTION_PICK))]),
  identify: identifyPrompts,
  porter: wearPrompts,
  patrons: wearPrompts,
  descent: (world: World, item: ItemInstance): readonly Prompt[] => (usable(world, item) ? inventoryHints('use') : isUnidentified(item) ? [] : inventoryHints('equip')),
};

function inventoryPrompts(world: World, item: ItemInstance): readonly Prompt[] {
  if (bookOf(world.content, baseOf(world.content, item)) !== null) return inventoryHints('read');
  const kind: ServiceKind | null = serviceOf(world);
  if (kind === null) return wearPrompts(world, item);
  return SERVICE_HINTS[kind](world, item);
}

export function unsellable(world: World, item: ItemInstance, unverified: boolean): boolean {
  return unverified && !isStoryItem(world.content, item);
}

export function inventoryHint(world: World, item: ItemInstance, touch: boolean, unverified: boolean): string {
  if (serviceOf(world) === 'auction' && unsellable(world, item, unverified)) return t(UNSELLABLE_HINT);
  return promptText(touch, ...inventoryPrompts(world, item));
}
