import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { Content, ItemSlot } from '../../sim/content/types.ts';
import { itemName, rarityOf, sourceItemName } from '../../sim/items.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { nameKey } from './chat-command.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { PointedItems } from '../hud/pointed-items.ts';
import { sourceText } from '../locale/source-text.ts';
import type { ChatItemHooks } from './chat-rows.ts';
import { namedParts } from './named-items.ts';
import type { NamedPart, OwnedItem } from './named-items.ts';

export interface WayfarerItemsOptions {
  readonly content: Content;
  readonly world: () => World | null;
  readonly me: () => string | null;
  readonly pointed: PointedItems;
  readonly muted: (name: string) => boolean;
  readonly show: (item: ItemInstance, x: number, y: number) => void;
}

export interface WayfarerItems {
  readonly hooks: Required<Pick<ChatItemHooks, 'named' | 'labelOwned' | 'showOwned'>>;
  hear(event: LiveEvent): void;
}

export function ownedItems(world: World): readonly OwnedItem[] {
  const worn: readonly OwnedItem[] = ITEM_SLOTS.flatMap((slot: ItemSlot): OwnedItem[] => {
    const item: ItemInstance | null = world.player.equipped[slot];
    return item === null ? [] : [{ item, worn: true }];
  });
  const kept: readonly OwnedItem[] = [...world.player.inventory, ...world.stash, ...world.satchel].flatMap((item: ItemInstance | null): OwnedItem[] => (item === null ? [] : [{ item, worn: false }]));
  return [...worn, ...kept];
}

export function createWayfarerItems(options: WayfarerItemsOptions): WayfarerItems {
  const { content, pointed } = options;
  const namesOf = (item: ItemInstance): readonly string[] => [itemName(content, item), sourceItemName(content, item, sourceText)];
  const toMe = (line: ChatLine, whispered: boolean): boolean => {
    if (line.resident !== true) return false;
    if (whispered) return true;
    const me: string | null = options.me();
    return me !== null && line.to !== undefined && nameKey(line.to) === nameKey(me);
  };
  const named = (line: ChatLine, whispered: boolean): readonly NamedPart[] | null => {
    const world: World | null = options.world();
    return world === null || !toMe(line, whispered) ? null : namedParts(line.text, ownedItems(world), namesOf);
  };
  const point = (wear: readonly string[]): void => {
    const world: World | null = options.world();
    const owned: readonly OwnedItem[] = world === null || wear.length === 0 ? [] : ownedItems(world);
    pointed.point(wear.flatMap((name: string): readonly number[] => namedParts(name, owned, namesOf).flatMap((part: NamedPart): readonly number[] => part.points)));
  };
  return {
    hooks: {
      named,
      labelOwned: (item: ItemInstance): string => rarityOf(content, item).color,
      showOwned: options.show,
    },
    hear(event: LiveEvent): void {
      if (event.type === 'thinking') point(options.muted(event.name) ? [] : (event.wear ?? []));
    },
  };
}
