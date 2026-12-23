import type { ItemSlot } from '../../sim/content/types.ts';
import { slotOf } from '../../sim/items.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { BagSheet } from './bag-sheet.ts';
import { createBagSheet } from './bag-sheet.ts';
import type { HudContext } from './context.ts';
import type { ItemCell } from './item-cell.ts';
import { itemTooltip } from './item-tooltip.ts';

export interface ShelfAction {
  readonly name: string;
  readonly refusal: () => string | null;
  readonly run: () => void;
}

export interface ShelfCard {
  read(view: ItemCell, place: string, action: ShelfAction): void;
  check(): void;
}

interface ShownCard {
  readonly view: ItemCell;
  readonly uid: number;
  readonly refusal: string | null;
  readonly again: () => void;
  readonly refusalNow: () => string | null;
}

export function createShelfCard(element: HTMLElement, context: HudContext): ShelfCard {
  const sheet: BagSheet = createBagSheet(element);
  let shown: ShownCard | null = null;
  const hide = (): void => {
    shown = null;
    sheet.hide();
  };
  new MutationObserver((): void => {
    if (!element.classList.contains('open')) hide();
  }).observe(element, { attributes: true, attributeFilter: ['class'] });
  const open = (view: ItemCell, item: ItemInstance, place: string, action: ShelfAction): void => {
    const slot: ItemSlot | null = slotOf(context.api.world.content, item);
    const worn: ItemInstance | null = slot === null ? null : context.api.world.player.equipped[slot];
    const refusal: string | null = action.refusal();
    shown = { view, uid: item.uid, refusal, again: (): void => open(view, item, place, action), refusalNow: action.refusal };
    const run = (): void => {
      hide();
      action.run();
    };
    sheet.show({ key: place, card: itemTooltip(context.api, item, worn, null), main: { name: action.name, ask: null, refusal, run }, other: null }, view.cell);
  };
  return {
    read(view: ItemCell, place: string, action: ShelfAction): void {
      const item: ItemInstance | null = view.current;
      if (item === null || sheet.shown() === place) hide();
      else open(view, item, place, action);
    },
    check(): void {
      if (shown === null) return;
      if (shown.view.current?.uid !== shown.uid) hide();
      else if (shown.refusalNow() !== shown.refusal) shown.again();
    },
  };
}
