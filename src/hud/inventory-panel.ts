import { companyPanel } from './company-panel.ts';
import { bookOf } from '../../sim/content/story.ts';
import type { ItemBaseDef, ItemSlot } from '../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { identifyCost, isUnidentified } from '../../sim/identify.ts';
import { baseOf, isStoryItem, rarityOf, slotOf } from '../../sim/items.ts';
import { countOf } from '../../sim/stacks.ts';
import { sellPrice } from '../../sim/world/trade.ts';
import type { ItemInstance, PlayerState } from '../../sim/world/types.ts';
import type { BagSheet, SheetAction } from './bag-sheet.ts';
import { createBagSheet } from './bag-sheet.ts';
import type { BetterMarks } from './better-marks.ts';
import { betterThanWorn, createBetterMarks, wornKey } from './better-marks.ts';
import type { CardVerb, CardVerbs } from './bag-card.ts';
import { cardVerbs, identifyShort, tapReads } from './bag-card.ts';
import type { BagIdentify } from './bag-identify.ts';
import { createBagIdentify } from './bag-identify.ts';
import { attachBagDrag } from './bag-drag.ts';
import type { BagDragHandle, BagHandOff } from './bag-drag.ts';
import { setCount } from './cell-count.ts';
import { markUnread } from './cell-unread.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, label, replay, retrigger } from './dom.ts';
import type { FreshItems } from './fresh-items.ts';
import { createFreshItems } from './fresh-items.ts';
import { iconSvg } from './icons.ts';
import { IDENTIFY_TEXT } from './identify-view.ts';
import { setPlate } from './item-art/plate.ts';
import { arrivalOrder, setPicture } from './item-picture.ts';
import { noteGrown, noteItem } from './item-travel.ts';
import { focusControls } from './gear-focus.ts';
import { createTryOn, type TryOn } from './try-on.ts';
import { itemTooltip } from './item-tooltip.ts';
import { attachTooltip } from './tooltip.ts';
import { guideCells } from './pointed-cells.ts';
import type { PointedCells } from './pointed-cells.ts';
import { PRESS_GESTURE, createPressTracker } from './press-gesture.ts';
import type { PressTimers, PressTracker } from './press-gesture.ts';
import { promptText, use } from './prompts.ts';
import type { PurseCount } from './purse-count.ts';
import { createPurseCount } from './purse-count.ts';
import type { BagAction, BagReceiver } from './trade-actions.ts';
import { RECEIVER_WORDS, SALE_WORDS, bagAction, handOff, inventoryHint, readReceiver, readSlot } from './trade-actions.ts';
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

const SLOT_GHOSTS: Readonly<Record<ItemSlot, string>> = {
  weapon: 'sword',
  head: 'helm',
  chest: 'tunic',
  hands: 'gloves',
  legs: 'legs',
  feet: 'boots',
  charm: 'charm',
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

function landingIn(holder: HTMLElement, receiver: BagReceiver): HTMLElement {
  const spot: Element | null = receiver === 'auction' ? holder.querySelector('.auction-picked .cell') : null;
  return spot instanceof HTMLElement && spot.getBoundingClientRect().width > 0 ? spot : holder;
}

export interface InventoryPanel extends PanelView {
  readonly tryOn: TryOn | null;
  rereadCharacter(): void;
}

export function createInventoryPanel(parent: HTMLElement, context: HudContext): InventoryPanel {
  const element: HTMLDivElement = el('div', 'hud-panel right inventory-panel', parent);
  element.dataset['pack'] = '';
  element.addEventListener('contextmenu', (event: MouseEvent): void => {
    event.preventDefault();
  });
  const head: HTMLDivElement = el('div', 'inv-head', element);
  label('panel-title', t('Inventory'), head);
  const purse: HTMLDivElement = el('div', 'bag-gold', head);
  el('span', 'bag-gold-coin', purse).innerHTML = iconSvg('coin');
  const gold: PurseCount = createPurseCount(purse, el('span', 'bag-gold-text', purse), false);
  const sortButton: HTMLButtonElement = el('button', 'trade-sort', head);
  sortButton.type = 'button';
  sortButton.textContent = t('Sort');
  sortButton.addEventListener('click', (): void => {
    disarm();
    context.tooltip.hide();
    context.api.send({ type: 'sort_inventory' });
  });

  const refreshCompany = companyPanel(element, context, SLOT_TITLES);
  const equipRow: HTMLDivElement = el('div', 'equip-row', element);
  const grid: HTMLDivElement = el('div', 'inv-grid', element);
  const foot: HTMLDivElement = el('div', 'bag-foot', element);
  const identify: BagIdentify = createBagIdentify(foot, context, (): void => gold.refuse());
  label('bag-foot-name', t('Compare gear by'), foot);
  const refreshFocus = focusControls(foot, context.api, (): void => context.tooltip.hide());
  const sheet: BagSheet = createBagSheet(element);
  const tryOn = context.api.gearStudio === undefined ? null : createTryOn(parent, equipRow, context, context.api.gearStudio, (): void => {
    disarm();
    sheet.hide();
    context.tooltip.hide();
  });
  const hint = (item: ItemInstance, text: string): string =>
    !context.api.touch && tryOn?.available(item) === true ? t('{controls} · Alt-click to try on', { controls: text }) : text;
  const fresh: FreshItems = createFreshItems((): PlayerState => context.api.world.player);
  const reads = (): boolean => context.api.touch && tapReads(context.api.world);

  const setItem = (view: CellView, item: ItemInstance | null): boolean => {
    setCount(view.cell, item === null ? 0 : countOf(item));
    markUnread(view.cell, item);
    if (item === null && view.current === null) return false;
    const image: string | null = item === null ? null : context.api.itemImage(item);
    if (item !== null && view.current !== null && item.uid === view.current.uid && image === view.image) {
      if (countOf(item) > countOf(view.current)) noteGrown(view.cell, item);
      view.current = item;
      return false;
    }
    const arriving: boolean = item !== null && view.current !== null && item.uid === view.current.uid && view.image === null && image !== null;
    noteItem(view.cell, view.current, item);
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

  const showSheet = (place: string, view: CellView, item: ItemInstance, equipped: ItemInstance | null, main: SheetAction | null, other: SheetAction | null, told: boolean = false): void => {
    const done = (action: SheetAction | null): SheetAction | null =>
      action === null
        ? null
        : {
            ...action,
            run: (): void => {
              if (action.stays !== true) sheet.hide();
              action.run();
            },
          };
    const light: { readonly light?: string } = told ? { light: rarityOf(context.api.world.content, item).color } : {};
    const preview = tryOn?.available(item) === true ? { preview: { name: t('Try on'), ask: null, refusal: null, run: (): void => tryOn.open(item) } } : {};
    sheet.show({ key: place, card: itemTooltip(context.api, item, equipped, null), main: done(main), other: done(other), ...preview, ...light }, view.cell);
  };

  const equipCells: Map<ItemSlot, CellView> = new Map<ItemSlot, CellView>();
  for (const slot of ITEM_SLOTS) {
    const holder: HTMLDivElement = el('div', 'equip', equipRow);
    holder.style.gridArea = slot;
    const view: CellView = buildCell(holder, 'cell big');
    const ghost: HTMLDivElement = el('div', 'cell-ghost', view.cell);
    ghost.innerHTML = iconSvg(SLOT_GHOSTS[slot]);
    view.cell.prepend(ghost);
    el('div', 'cell-worn-light', view.cell);
    label('equip-name', t(SLOT_TITLES[slot]), holder);
    equipCells.set(slot, view);
    attachTooltip(context.tooltip, view.cell, (): HTMLElement | null =>
      view.current === null || reads() ? null : itemTooltip(context.api, view.current, null, hint(view.current, promptText(context.api.touch, use(t(INVENTORY.hintEquipped))))),
    );
    view.cell.addEventListener('click', (event: MouseEvent): void => {
      if (view.current === null) return;
      context.tooltip.hide();
      if (event.altKey && tryOn?.available(view.current) === true) {
        tryOn.open(view.current);
        return;
      }
      if (event.shiftKey && context.api.linkItem !== undefined) {
        if (!context.api.linkItem(view.current)) retrigger(view.cell, 'deny');
        return;
      }
      const takeOff = (): void => context.api.send({ type: 'unequip', slot });
      if (!reads()) {
        takeOff();
        return;
      }
      if (sheet.shown() === slot) sheet.hide();
      else showSheet(slot, view, view.current, null, { name: t('Unequip'), ask: null, refusal: null, run: takeOff }, null);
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
  const receiverAt = (index: number, view: CellView, x: number, y: number): BagHandOff | null => {
    for (const node of document.elementsFromPoint(x, y)) {
      const holder: Element | null = node.closest('[data-bag-receiver]');
      if (!(holder instanceof HTMLElement)) continue;
      const receiver: BagReceiver | null = readReceiver(holder.dataset['bagReceiver']);
      if (receiver === null) continue;
      const spot: Element | null = receiver === 'stash' ? node.closest('[data-stash-slot]') : null;
      const slot: HTMLElement | null = spot instanceof HTMLElement && holder.contains(spot) ? spot : null;
      const action: BagAction | null = handOff(context.api.world, index, receiver, slot === null ? null : readSlot(slot.dataset['stashSlot']));
      if (action === null) return null;
      return { target: slot ?? landingIn(holder, receiver), word: t(RECEIVER_WORDS[receiver]), take: (): void => act(index, view, action) };
    }
    return null;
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
  const wornBeside = (item: ItemInstance): ItemInstance | null => {
    const slot: ItemSlot | null = slotOf(context.api.world.content, item);
    return slot === null ? null : context.api.world.player.equipped[slot];
  };
  let asked: number | null = null;
  const showCard = (index: number, view: CellView, item: ItemInstance, told: boolean = false): void => {
    const wear = (): void => act(index, view, bagAction(context.api.world, index, 'click'));
    const actions: Readonly<Record<CardVerb, () => SheetAction>> = {
      sell: (): SheetAction => ({ name: SALE_WORDS.button(sellPrice(context.api.world.content, item)), ask: null, refusal: null, run: (): void => context.api.send({ type: 'trade', action: { type: 'sell_many', uids: [item.uid] } }) }),
      equip: (): SheetAction => ({ name: t('Equip'), ask: null, refusal: null, run: wear }),
      use: (): SheetAction => ({ name: t('Use'), ask: null, refusal: null, run: wear }),
      identify: (): SheetAction => {
        const short: number = identifyShort(context.api.world, item);
        const pay = (): void => {
          asked = item.uid;
          wear();
        };
        return { name: IDENTIFY_TEXT.button(identifyCost(context.api.world.content, item)), ask: null, refusal: short > 0 ? IDENTIFY_TEXT.short(short) : null, stays: true, run: pay };
      },
      drop: (): SheetAction => ({ name: t('Drop'), ask: t('Drop it?'), refusal: null, run: (): void => act(index, view, bagAction(context.api.world, index, 'right')) }),
    };
    const { main, other }: CardVerbs = cardVerbs(context.api.world, index);
    showSheet(String(index), view, item, wornBeside(item), main === null ? null : actions[main](), other === null ? null : actions[other](), told);
  };
  const tellRevealed = (): boolean => {
    const index: number = asked === null ? -1 : inventoryCells.findIndex((held: CellView): boolean => held.current?.uid === asked);
    const view: CellView | undefined = inventoryCells[index];
    if (view === undefined || view.current === null || isUnidentified(view.current)) return false;
    asked = null;
    if (sheet.shown() !== String(index)) return false;
    showCard(index, view, view.current, true);
    return true;
  };
  for (let index: number = 0; index < context.api.world.content.player.inventorySize; index += 1) {
    const view: CellView = buildCell(grid, 'cell');
    view.cell.dataset['packSlot'] = String(index);
    label('cell-drop', t(INVENTORY.dropAsk), view.cell);
    el('div', 'cell-new', view.cell);
    el('div', 'cell-better', view.cell);
    view.cell.addEventListener('pointerenter', (): void => {
      if (view.current === null) return;
      fresh.see(view.current.uid);
      view.cell.classList.remove('fresh');
    });
    inventoryCells.push(view);
    inventoryPlaces.push(view.cell);
    attachTooltip(context.tooltip, view.cell, (): HTMLElement | null => {
      const item: ItemInstance | null = view.current;
      if (item === null || reads()) return null;
      return itemTooltip(context.api, item, wornBeside(item), hint(item, inventoryHint(context.api.world, item, context.api.touch, context.api.unverified(item))));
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
      receiver: (x: number, y: number): BagHandOff | null => receiverAt(index, view, x, y),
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
      if (event.altKey && tryOn?.available(view.current) === true) {
        tryOn.open(view.current);
        return;
      }
      if (event.shiftKey && context.api.world.service?.kind === 'vendor') {
        act(index, view, bagAction(context.api.world, index, 'right'));
        return;
      }
      if (event.shiftKey && context.api.linkItem !== undefined) {
        if (!context.api.linkItem(view.current)) retrigger(view.cell, 'deny');
        return;
      }
      if (bookOf(context.api.world.content, baseOf(context.api.world.content, view.current)) !== null) {
        context.api.readBook(view.current);
        return;
      }
      if (reads()) {
        if (sheet.shown() === String(index)) sheet.hide();
        else showCard(index, view, view.current);
        return;
      }
      act(index, view, bagAction(context.api.world, index, event.ctrlKey || event.metaKey ? 'ctrl' : 'click'));
    });
    view.cell.addEventListener('contextmenu', (): void => {
      if (press.ownsMenu()) return;
      alternate(index, view);
    });
  }

  const better: BetterMarks = createBetterMarks(
    {
      next: (task: () => void): number => window.requestAnimationFrame(task),
      cancel: (id: number): void => window.cancelAnimationFrame(id),
    },
    (): string => wornKey(context.api),
    (item: ItemInstance): boolean => betterThanWorn(context.api, item),
    (): void => markBetter(),
  );
  const markBetter = (): void => {
    for (const view of inventoryCells) view.cell.classList.toggle('better', view.current !== null && better.has(view.current.uid));
  };
  const markFresh = (): void => {
    for (const view of inventoryCells) view.cell.classList.toggle('fresh', view.current !== null && fresh.has(view.current.uid));
  };
  let open: boolean = false;
  new MutationObserver((): void => {
    const next: boolean = element.classList.contains('open');
    if (next === open) return;
    open = next;
    if (open) {
      guide.frame();
      return;
    }
    guide.closed();
    sheet.hide();
    better.stop();
    fresh.settle();
  }).observe(element, { attributes: true, attributeFilter: ['class'] });
  const markOffered = (): void => {
    for (const view of inventoryCells) view.cell.classList.toggle('offered', view.current !== null && context.sale.uids().includes(view.current.uid));
  };
  context.sale.watch(markOffered);
  const guide: PointedCells = guideCells(element, element, context.api.pointed, [...equipCells.values(), ...inventoryCells], (): void => element.classList.remove('show-company'));
  return {
    element,
    tryOn,
    rereadCharacter: (): void => {
      tryOn?.close();
      fresh.settle();
    },
    refresh(): void {
      tryOn?.refresh();
      refreshFocus();
      refreshCompany();
      const player: PlayerState = context.api.world.player;
      gold.show(Math.round(player.gold), open);
      identify.show(context.api.world);
      let changed: boolean = false;
      for (const slot of ITEM_SLOTS) {
        const view: CellView | undefined = equipCells.get(slot);
        if (view === undefined) continue;
        const before: number | null = view.current?.uid ?? null;
        if (!setItem(view, player.equipped[slot])) continue;
        changed = true;
        if (open && view.current !== null && view.current.uid !== before) {
          view.cell.style.setProperty('--worn-light', rarityOf(context.api.world.content, view.current).color);
          replay(view.cell, 'worn-now');
        }
      }
      inventoryCells.forEach((view: CellView, index: number): void => {
        if (setItem(view, player.inventory[index] ?? null)) changed = true;
      });
      markOffered();
      markFresh();
      better.ask(player.inventory);
      markBetter();
      context.api.pointed?.worn(ITEM_SLOTS.flatMap((slot: ItemSlot): number[] => (player.equipped[slot] === null ? [] : [player.equipped[slot].uid])));
      if (changed) guide.mark();
      guide.frame();
      if (armed !== null && (player.inventory[armed.index]?.uid !== armed.uid || !element.classList.contains('open'))) disarm();
      if (changed) context.tooltip.hide();
      if (!tellRevealed() && changed) sheet.hide();
    },
  };
}
