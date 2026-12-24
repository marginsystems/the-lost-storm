import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { Content, ItemSlot, SkillTreeNodeDef } from '../../sim/content/types.ts';
import { itemName, rarityOf, sourceItemName } from '../../sim/items.ts';
import { findNode } from '../../sim/progression.ts';
import type { FullPlan, GearAudit } from '../../sim/audit/audit.ts';
import type { Swap } from '../../sim/audit/owned.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { nameKey } from './chat-command.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { LiveEvent } from '../backend/live.ts';
import { placeTint } from '../hud/chart-model.ts';
import type { PointedItems } from '../hud/pointed-items.ts';
import type { PlaceAdvice } from '../hud/tree-search.ts';
import { sourceText } from '../locale/source-text.ts';
import type { ChatItemHooks } from './chat-rows.ts';
import { itemSpans, lineParts } from './line-parts.ts';
import type { LinePart } from './line-parts.ts';
import { namedParts } from './named-items.ts';
import type { NamedPart, OwnedItem } from './named-items.ts';
import { lineNames } from './named-lines.ts';
import type { LineNames } from './named-lines.ts';
import { placeNames, placeSpans } from './named-places.ts';
import type { PlaceNames, PlacePicks, PlaceSpan } from './named-places.ts';
import { createWayfarerAudit } from './wayfarer-audit.ts';
import type { WayfarerAudit } from './wayfarer-audit.ts';

export interface WayfarerItemsOptions {
  readonly content: Content;
  readonly world: () => World | null;
  readonly me: () => string | null;
  readonly pointed: PointedItems;
  readonly muted: (name: string) => boolean;
  readonly show: (item: ItemInstance, x: number, y: number) => void;
  readonly find: (item: ItemInstance) => boolean;
  readonly showPlaces: (advice: PlaceAdvice) => void;
  readonly audit?: WayfarerAudit;
}

export interface WayfarerItems {
  readonly hooks: Required<Pick<ChatItemHooks, 'named' | 'labelOwned' | 'showOwned' | 'findOwned' | 'placeColor' | 'showPlaces'>>;
  hear(event: LiveEvent): void;
  frame(): void;
}

export function ownedItems(world: World): readonly OwnedItem[] {
  const worn: readonly OwnedItem[] = ITEM_SLOTS.flatMap((slot: ItemSlot): OwnedItem[] => {
    const item: ItemInstance | null = world.player.equipped[slot];
    return item === null ? [] : [{ item, worn: true }];
  });
  const kept: readonly OwnedItem[] = [...world.player.inventory, ...world.stash, ...world.satchel].flatMap((item: ItemInstance | null): OwnedItem[] => (item === null ? [] : [{ item, worn: false }]));
  return [...worn, ...kept];
}

function idsOf(nodes: readonly SkillTreeNodeDef[]): readonly string[] {
  return nodes.map((node: SkillTreeNodeDef): string => node.id);
}

interface Advice {
  readonly picks: PlacePicks | null;
  readonly swaps: readonly number[];
}

function adviceOf(told: GearAudit | null): Advice {
  if (told === null) return { picks: null, swaps: [] };
  const swaps: readonly number[] = told.plans.flatMap((plan: FullPlan): number[] => plan.swaps.map((swap: Swap): number => swap.item.uid));
  return { picks: { points: idsOf(told.points.places), idle: idsOf(told.points.idle) }, swaps };
}

export function createWayfarerItems(options: WayfarerItemsOptions): WayfarerItems {
  const { content, pointed } = options;
  const audit: WayfarerAudit = options.audit ?? createWayfarerAudit();
  const placed: WeakMap<ChatLine, readonly PlaceSpan[]> = new WeakMap<ChatLine, readonly PlaceSpan[]>();
  const advised: WeakMap<ChatLine, Advice> = new WeakMap<ChatLine, Advice>();
  let places: PlaceNames | null = null;
  let lines: LineNames | null = null;
  const namesOf = (item: ItemInstance): readonly string[] => [itemName(content, item), sourceItemName(content, item, sourceText)];
  const toMe = (line: ChatLine, whispered: boolean): boolean => {
    if (line.resident !== true) return false;
    if (whispered) return true;
    const me: string | null = options.me();
    return me !== null && line.to !== undefined && nameKey(line.to) === nameKey(me);
  };
  const adviceIn = (line: ChatLine): Advice => {
    const known: Advice | undefined = advised.get(line);
    if (known !== undefined) return known;
    const advice: Advice = adviceOf(audit.read());
    advised.set(line, advice);
    return advice;
  };
  const itemsIn = (text: string, owned: readonly OwnedItem[], swaps: readonly number[]): readonly NamedPart[] => {
    lines ??= lineNames(content, sourceText);
    return namedParts(text, owned, namesOf, { lines, advised: swaps });
  };
  const placesIn = (line: ChatLine, world: World, items: readonly NamedPart[]): readonly PlaceSpan[] => {
    const known: readonly PlaceSpan[] | undefined = placed.get(line);
    if (known !== undefined) return known;
    places ??= placeNames(content, sourceText);
    const spans: readonly PlaceSpan[] = placeSpans(line.text, places, world.player, adviceIn(line).picks, itemSpans(items));
    placed.set(line, spans);
    return spans;
  };
  const named = (line: ChatLine, whispered: boolean): readonly LinePart[] | null => {
    const world: World | null = options.world();
    if (world === null || !toMe(line, whispered)) return null;
    const items: readonly NamedPart[] = itemsIn(line.text, ownedItems(world), adviceIn(line).swaps);
    return lineParts(items, placesIn(line, world, items));
  };
  const point = (wear: readonly string[]): void => {
    const world: World | null = options.world();
    if (world === null || wear.length === 0) {
      pointed.point([]);
      return;
    }
    const spare: readonly OwnedItem[] = ownedItems(world).filter((entry: OwnedItem): boolean => !entry.worn);
    const { swaps }: Advice = adviceOf(audit.read());
    pointed.point(wear.flatMap((name: string): readonly number[] => itemsIn(name, spare, swaps).flatMap((part: NamedPart): number[] => (part.item === null ? [] : [part.item.uid]))));
  };
  return {
    hooks: {
      named,
      labelOwned: (item: ItemInstance): string => rarityOf(content, item).color,
      showOwned: options.show,
      findOwned: options.find,
      placeColor(place: string): string {
        const node: SkillTreeNodeDef | null = findNode(content, place);
        return node === null ? '' : placeTint(content, node);
      },
      showPlaces: options.showPlaces,
    },
    hear(event: LiveEvent): void {
      if (event.type !== 'thinking') return;
      const muted: boolean = options.muted(event.name);
      if (event.on) audit.ask(muted ? null : options.world());
      point(muted ? [] : (event.wear ?? []));
    },
    frame: (): void => audit.frame(),
  };
}
