import { isUnidentified } from '../../sim/identify.ts';
import { slotOf } from '../../sim/items.ts';
import { key, t } from '../../sim/text/translate.ts';
import { buysBack, sellPrice } from '../../sim/world/trade.ts';
import type { Command, ItemInstance, World } from '../../sim/world/types.ts';
import type { BetterMarks } from './better-marks.ts';
import type { HudContext } from './context.ts';
import { el, label, retrigger, setClass, setText } from './dom.ts';
import type { JunkRarity } from './trade-actions.ts';
import { SALE_WORDS, saleCommand } from './trade-actions.ts';

const NOTE: string = key('Common and magic gear worse than what you wear');

const SPARE_RARITIES: ReadonlySet<string> = new Set<string>(['common', 'magic'] satisfies JunkRarity[]);

export type Weighed = Pick<BetterMarks, 'has' | 'knows'>;

export interface Spares {
  readonly uids: readonly number[];
  readonly gold: number;
}

const NONE: Spares = { uids: [], gold: 0 };

export function mightSpare(world: World, item: ItemInstance): boolean {
  return SPARE_RARITIES.has(item.rarity) && item.pendingTicket === undefined && !isUnidentified(item) && slotOf(world.content, item) !== null && buysBack(world, item);
}

function candidates(world: World): readonly ItemInstance[] {
  if (world.service?.kind !== 'vendor') return [];
  return world.player.inventory.filter((item: ItemInstance | null): item is ItemInstance => item !== null && mightSpare(world, item));
}

export function sparesOf(world: World, noBetter: Weighed): Spares {
  const held: readonly ItemInstance[] = candidates(world);
  if (held.some((item: ItemInstance): boolean => !noBetter.knows(item.uid))) return NONE;
  const price = (item: ItemInstance): number => sellPrice(world.content, item);
  const spare: readonly ItemInstance[] = held.filter((item: ItemInstance): boolean => noBetter.has(item.uid)).toSorted((a: ItemInstance, b: ItemInstance): number => price(a) - price(b));
  return { uids: spare.map((item: ItemInstance): number => item.uid), gold: spare.reduce((sum: number, item: ItemInstance): number => sum + price(item), 0) };
}

export interface SpareSale {
  show(world: World): void;
}

export function createSpareSale(parent: HTMLElement, context: HudContext, noBetter: BetterMarks): SpareSale {
  const row: HTMLDivElement = el('div', 'trade-spares', parent);
  const body: HTMLDivElement = el('div', 'trade-spares-body', row);
  const button: HTMLButtonElement = el('button', 'trade-sell shown', body);
  button.type = 'button';
  button.tabIndex = -1;
  label('trade-spares-note', t(NOTE), body);
  let shown: Spares = NONE;
  button.addEventListener('click', (): void => {
    const command: Command | null = saleCommand(context.api.world, shown.uids);
    if (command === null) {
      retrigger(button, 'deny');
      return;
    }
    context.tooltip.hide();
    context.api.send(command);
  });
  return {
    show(world: World): void {
      noBetter.ask(candidates(world));
      shown = sparesOf(world, noBetter);
      const any: boolean = shown.uids.length > 0;
      if (any) setText(button, SALE_WORDS.spares(shown.uids.length, shown.gold), row.classList.contains('shown'));
      setClass(row, 'shown', any);
      button.tabIndex = any ? 0 : -1;
    },
  };
}
