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
  readonly refusal: string | null;
  readonly run: () => void;
}

export interface ShelfCard {
  read(view: ItemCell, place: string, action: ShelfAction): void;
  check(): void;
}

export function createShelfCard(element: HTMLElement, context: HudContext): ShelfCard {
  const sheet: BagSheet = createBagSheet(element);
  let shown: { readonly view: ItemCell; readonly uid: number } | null = null;
  const hide = (): void => {
    shown = null;
    sheet.hide();
  };
  new MutationObserver((): void => {
    if (!element.classList.contains('open')) hide();
  }).observe(element, { attributes: true, attributeFilter: ['class'] });
  return {
    read(view: ItemCell, place: string, action: ShelfAction): void {
      const item: ItemInstance | null = view.current;
      if (item === null || sheet.shown() === place) {
        hide();
        return;
      }
      const slot: ItemSlot | null = slotOf(context.api.world.content, item);
      const worn: ItemInstance | null = slot === null ? null : context.api.world.player.equipped[slot];
      shown = { view, uid: item.uid };
      const run = (): void => {
        hide();
        action.run();
      };
      sheet.show({ key: place, card: itemTooltip(context.api, item, worn, null), main: { name: action.name, ask: null, refusal: action.refusal, run }, other: null }, view.cell);
    },
    check(): void {
      if (shown !== null && shown.view.current?.uid !== shown.uid) hide();
    },
  };
}
