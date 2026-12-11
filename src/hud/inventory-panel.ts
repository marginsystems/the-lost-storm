import { bookOf } from '../../sim/content/story.ts';
import type { ItemBaseDef, ItemSlot } from '../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { baseOf, isStoryItem, rarityOf, slotOf } from '../../sim/items.ts';
import { countOf } from '../../sim/stacks.ts';
import type { ItemInstance, PlayerState } from '../../sim/world/types.ts';
import { attachBagDrag } from './bag-drag.ts';
import type { BagDragHandle } from './bag-drag.ts';
import { setCount } from './cell-count.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, label, replay, retrigger } from './dom.ts';
import { setPlate } from './item-art/plate.ts';
import { arrivalOrder, setPicture } from './item-picture.ts';
import { itemTooltip } from './item-tooltip.ts';
import { attachTooltip } from './tooltip.ts';
import { PRESS_GESTURE, createPressTracker } from './press-gesture.ts';
import type { PressTimers, PressTracker } from './press-gesture.ts';
import { promptText, use } from './prompts.ts';
import type { BagAction } from './trade-actions.ts';
import { bagAction, inventoryHint } from './trade-actions.ts';
import { key, t } from '../../sim/text/translate.ts';

const INVENTORY = {
  hintEquipped: key('unequip'),
  dropAsk: key('Drop?'),
  dropConfirmMs: 2600,
} as const;

const WINDOW_TIMERS: PressTimers = {
  after(ms: number, task: () => void): () => void {
    const timer: number = window.setTimeout(task, ms);
    return (): void => {
      window.clearTimeout(timer);
    };
  },
};

const SLOT_TITLES: Readonly<Record<ItemSlot, string>> = {
  weapon: key('Weapon'),
  head: key('Head'),
  chest: key('Chest'),
  hands: key('Hands'),
  legs: key('Legs'),
  feet: key('Feet'),
  charm: key('Charm'),
};

interface CellView {
  readonly cell: HTMLElement;
  readonly item: HTMLElement;
  current: ItemInstance | null;
  image: string | null;
}

function buildCell(cellParent: HTMLElement, className: string): CellView {
  const cell: HTMLDivElement = el('div', className, cellParent);
  const item: HTMLDivElement = el('div', 'cell-item', cell);
  return { cell, item, current: null, image: null };
}

export function createInventoryPanel(parent: HTMLElement, context: HudContext): PanelView {
  const element: HTMLDivElement = el('div', 'hud-panel right inventory-panel', parent);
  element.addEventListener('contextmenu', (event: MouseEvent): void => {
    event.preventDefault();
  });
  label('panel-title', t('Inventory'), element);

  const equipRow: HTMLDivElement = el('div', 'equip-row', element);
  const grid: HTMLDivElement = el('div', 'inv-grid', element);

  const setItem = (view: CellView, item: ItemInstance | null): boolean => {
    setCount(view.cell, item === null ? 0 : countOf(item));
    if (item === null && view.current === null) return false;
    const image: string | null = item === null ? null : context.api.itemImage(item);
    if (item !== null && view.current !== null && item.uid === view.current.uid && image === view.image) {
      view.current = item;
      return false;
    }
    const arriving: boolean = item !== null && view.current !== null && item.uid === view.current.uid && view.image === null && image !== null;
    view.current = item;
    view.image = image;
    if (item === null) {
      view.item.classList.remove('filled');
      return true;
    }
    const base: ItemBaseDef | null = baseOf(context.api.world.content, item);
    setPicture(view.item, image, base, arriving ? arrivalOrder(item.uid) : null);
    setPlate(view.item, rarityOf(context.api.world.content, item));
    view.item.classList.add('filled');
    if (!arriving) replay(view.item, 'pop');
    return true;
  };

  const equipCells: Map<ItemSlot, CellView> = new Map<ItemSlot, CellView>();
  for (const slot of ITEM_SLOTS) {
    const holder: HTMLDivElement = el('div', 'equip', equipRow);
    holder.style.gridArea = slot;
    const view: CellView = buildCell(holder, 'cell big');
    label('equip-name', t(SLOT_TITLES[slot]), holder);
    equipCells.set(slot, view);
    attachTooltip(context.tooltip, view.cell, (): HTMLElement | null =>
      view.current === null ? null : itemTooltip(context.api, view.current, null, promptText(context.api.touch, use(t(INVENTORY.hintEquipped)))),
    );
    view.cell.addEventListener('click', (): void => {
      if (view.current === null) return;
      context.tooltip.hide();
      context.api.send({ type: 'unequip', slot });
    });
  }

  const inventoryCells: CellView[] = [];
  const inventoryPlaces: HTMLElement[] = [];
  let armed: { readonly index: number; readonly uid: number; readonly timer: number } | null = null;
  const disarm = (): void => {
    if (armed === null) return;
    window.clearTimeout(armed.timer);
    inventoryCells[armed.index]?.cell.classList.remove('arming');
    armed = null;
  };
  const arm = (index: number, view: CellView, item: ItemInstance): void => {
    disarm();
    view.cell.classList.add('arming');
    armed = { index, uid: item.uid, timer: window.setTimeout(disarm, INVENTORY.dropConfirmMs) };
  };
  const act = (index: number, view: CellView, action: BagAction): void => {
    switch (action.kind) {
      case 'send':
        context.api.send(action.command);
        return;
      case 'offer':
        context.sale.toggle(action.uid);
        return;
      case 'pick':
        if (context.api.auction === null) retrigger(view.cell, 'deny');
        else context.api.auction.pick({ place: 'bag', index });
        return;
      case 'deny':
        retrigger(view.cell, 'deny');
        return;
    }
  };
  const alternate = (index: number, view: CellView): void => {
    const item: ItemInstance | null = view.current;
    if (item === null) return;
    context.tooltip.hide();
    const action: BagAction = bagAction(context.api.world, index, 'right');
    if (action.kind === 'send' && action.command.type === 'drop' && (armed === null || armed.index !== index || armed.uid !== item.uid)) {
      arm(index, view, item);
      return;
    }
    disarm();
    act(index, view, action);
  };
  for (let index: number = 0; index < context.api.world.content.player.inventorySize; index += 1) {
    const view: CellView = buildCell(grid, 'cell');
    label('cell-drop', t(INVENTORY.dropAsk), view.cell);
    inventoryCells.push(view);
    inventoryPlaces.push(view.cell);
    attachTooltip(context.tooltip, view.cell, (): HTMLElement | null => {
      const item: ItemInstance | null = view.current;
      if (item === null) return null;
      const content = context.api.world.content;
      const slot: ItemSlot | null = slotOf(content, item);
      const equipped: ItemInstance | null = slot === null ? null : context.api.world.player.equipped[slot];
      return itemTooltip(context.api, item, equipped, inventoryHint(context.api.world, item, context.api.touch, context.api.unverified(item)));
    });
    const drag: BagDragHandle = attachBagDrag({
      root: parent,
      panel: element,
      cell: view.cell,
      item: view.item,
      places: inventoryPlaces,
      canDrag: (): boolean => view.current !== null,
      canLeave: (): boolean => view.current !== null && !isStoryItem(context.api.world.content, view.current),
      started: (): void => {
        disarm();
        context.tooltip.hide();
      },
      dropped: (): void => {
        if (view.current !== null) context.api.send({ type: 'drop', inventoryIndex: index });
      },
      moved: (to: number): void => {
        if (view.current !== null) context.api.send({ type: 'arrange', from: index, to });
      },
    });
    el('div', 'cell-hold', view.cell);
    view.cell.style.setProperty('--hold-ms', `${String(PRESS_GESTURE.holdMs)}ms`);
    const press: PressTracker = createPressTracker({
      timers: WINDOW_TIMERS,
      now: (): number => performance.now(),
      holds: (): boolean => view.current !== null && bagAction(context.api.world, index, 'right').kind === 'offer',
      building: (on: boolean): void => {
        view.cell.classList.toggle('holding', on);
      },
      held: (): void => {
        const action: BagAction = bagAction(context.api.world, index, 'right');
        if (action.kind !== 'offer') return;
        context.tooltip.hide();
        act(index, view, action);
        replay(view.item, 'pop');
      },
    });
    view.cell.addEventListener('pointerdown', (event: PointerEvent): void => {
      if (event.pointerType === 'touch') press.down(event.pointerId, event.clientX, event.clientY);
      else press.forget();
    });
    view.cell.addEventListener('pointermove', (event: PointerEvent): void => {
      press.move(event.pointerId, event.clientX, event.clientY);
    });
    view.cell.addEventListener('pointerup', (event: PointerEvent): void => {
      press.up(event.pointerId);
    });
    view.cell.addEventListener('pointercancel', (event: PointerEvent): void => {
      press.cancel(event.pointerId);
    });
    view.cell.addEventListener('click', (event: MouseEvent): void => {
      const swallowed: boolean = press.click();
      if (drag.consumeClick() || swallowed) return;
      disarm();
      if (view.current === null) return;
      context.tooltip.hide();
      if (event.shiftKey && context.api.world.service?.kind === 'vendor') {
        act(index, view, bagAction(context.api.world, index, 'right'));
        return;
      }
      if (bookOf(context.api.world.content, baseOf(context.api.world.content, view.current)) !== null) {
        context.api.readBook(view.current);
        return;
      }
      act(index, view, bagAction(context.api.world, index, event.ctrlKey || event.metaKey ? 'ctrl' : 'click'));
    });
    view.cell.addEventListener('contextmenu', (): void => {
      if (press.ownsMenu()) return;
      alternate(index, view);
    });
  }

  const markOffered = (): void => {
    for (const view of inventoryCells) view.cell.classList.toggle('offered', view.current !== null && context.sale.uids().includes(view.current.uid));
  };
  context.sale.watch(markOffered);
  return {
    element,
    refresh(): void {
      const player: PlayerState = context.api.world.player;
      let changed: boolean = false;
      for (const slot of ITEM_SLOTS) {
        const view: CellView | undefined = equipCells.get(slot);
        if (view !== undefined && setItem(view, player.equipped[slot])) changed = true;
      }
      inventoryCells.forEach((view: CellView, index: number): void => {
        if (setItem(view, player.inventory[index] ?? null)) changed = true;
      });
      markOffered();
      if (armed !== null && (player.inventory[armed.index]?.uid !== armed.uid || !element.classList.contains('open'))) disarm();
      if (changed) context.tooltip.hide();
    },
  };
}
