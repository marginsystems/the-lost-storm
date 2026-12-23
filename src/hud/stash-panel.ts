import type { Content, ItemBaseDef, ItemSlot } from '../../sim/content/types.ts';
import { isUnidentified } from '../../sim/identify.ts';
import { baseOf, itemLines, itemName, rarityOf, rarityRank, slotName, slotOf } from '../../sim/items.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { askForBag } from './ask-for-bag.ts';
import { attachBagDrag } from './bag-drag.ts';
import type { BagDragHandle, BagHandOff } from './bag-drag.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, label, retrigger, setClass, setText } from './dom.ts';
import type { ItemCell } from './item-cell.ts';
import { createItemCell, showItem } from './item-cell.ts';
import { promptText, use } from './prompts.ts';
import { readSlot } from './trade-actions.ts';
import type { ScrollFade } from './scroll-fade.ts';
import { watchScrollFade } from './scroll-fade.ts';
import type { ShelfCard } from './shelf-card.ts';
import { createShelfCard } from './shelf-card.ts';
import { key, t } from '../../sim/text/translate.ts';

const STASH = {
  hint: key('take'),
  sort: key('Sort'),
  searchPlaceholder: key('Search stash...'),
  searchLabel: key('Search stash'),
  clearSearch: key('Clear search'),
  packWord: key('Take'),
} as const;

interface PackSpot {
  readonly target: HTMLElement;
  readonly slot: number | null;
}

function packAt(x: number, y: number): PackSpot | null {
  for (const node of document.elementsFromPoint(x, y)) {
    const panel: Element | null = node.closest('[data-pack]');
    if (!(panel instanceof HTMLElement)) continue;
    const spot: Element | null = node.closest('[data-pack-slot]');
    if (spot instanceof HTMLElement && panel.contains(spot)) return { target: spot, slot: readSlot(spot.dataset['packSlot']) };
    return { target: panel, slot: null };
  }
  return null;
}

export type StashRarityFilter = 'all' | 'magic' | 'rare' | 'stormtouched';

export const STASH_FILTERS: readonly { readonly id: StashRarityFilter; readonly label: string }[] = [
  { id: 'all', label: key('All') },
  { id: 'magic', label: key('Magic+') },
  { id: 'rare', label: key('Rare+') },
  { id: 'stormtouched', label: key('Legendary') },
];

export function matchesStashFilter(content: Content, item: ItemInstance, query: string, rarity: StashRarityFilter): boolean {
  if (rarity !== 'all') {
    const minRank: number = rarityRank(content, rarity);
    if (minRank >= 0 && rarityRank(content, item.rarity) < minRank) return false;
  }
  const trimmed: string = query.trim().toLowerCase();
  if (trimmed === '') return true;
  const terms: readonly string[] = trimmed.split(/\s+/);
  const base: ItemBaseDef | null = baseOf(content, item);
  const slot: ItemSlot | null = slotOf(content, item);
  const parts: string[] = [
    itemName(content, item),
    base?.name ?? '',
    slot === null ? '' : slotName(slot),
    rarityOf(content, item).name,
  ];
  if (!isUnidentified(item)) {
    for (const line of itemLines(content, item)) parts.push(line.text);
    for (const rolled of item.affixes) {
      const affix = content.affixes.get(rolled.affix);
      if (affix !== undefined) parts.push(affix.label);
    }
  }
  const haystack: string = parts.join(' ').toLowerCase();
  return terms.every((term: string): boolean => haystack.includes(term));
}

export function emptyWords(used: number, filtering: boolean, shown: number, touch: boolean): string | null {
  if (used === 0) return touch ? t('Nothing stored yet. Tap an item in your bag to keep it here.') : t('Nothing stored yet. Click an item in your bag to keep it here.');
  return filtering && shown === 0 ? t('Nothing in the stash matches') : null;
}

export function createStashPanel(parent: HTMLElement, context: HudContext, kind: 'stash' | 'porter' = 'stash'): PanelView {
  const element: HTMLDivElement = el('div', 'hud-panel right beside trade-panel stash-panel', parent);
  element.dataset['bagReceiver'] = 'stash';
  const porter: boolean = kind === 'porter';
  const title: string = porter ? t('Porter’s satchel') : t('Stash');
  element.dataset['tab'] = title;
  element.addEventListener('contextmenu', (event: MouseEvent): void => {
    event.preventDefault();
  });
  const head: HTMLDivElement = el('div', 'trade-head', element);
  label('panel-title', title, head);
  const headRight: HTMLDivElement = el('div', 'stash-head-right', head);
  const tally: HTMLDivElement = label('trade-role', '', headRight);
  if (!porter) {
    const sortButton: HTMLButtonElement = el('button', 'trade-sort', headRight);
    sortButton.type = 'button';
    sortButton.textContent = t(STASH.sort);
    sortButton.addEventListener('click', (): void => {
      context.tooltip.hide();
      context.api.send({ type: 'trade', action: { type: 'sort_stash' } });
    });
  }
  const hire = porter ? el('button', 'loot-choice porter-hire', element) : null;
  const status = porter ? label('trade-role', '', element) : null;
  if (hire !== null) {
    hire.type = 'button';
    hire.textContent = t('Hire for 1 hour · {price} gold', { price: context.api.world.content.trade.porter.price });
    hire.addEventListener('click', (): void => context.api.send({ type: 'trade', action: { type: 'hire_porter' } }));
    label('trade-role', t('Collects equipment allowed by your loot filter.'), element);
  }

  let query: string = '';
  let rarityFilter: StashRarityFilter = 'all';
  const filterButtons: Map<StashRarityFilter, HTMLButtonElement> = new Map<StashRarityFilter, HTMLButtonElement>();
  let clearButton: HTMLButtonElement | null = null;
  let searchInput: HTMLInputElement | null = null;

  if (!porter) {
    const tools: HTMLDivElement = el('div', 'stash-tools', element);
    const searchRow: HTMLDivElement = el('div', 'stash-search-row', tools);
    searchInput = el('input', 'stash-search', searchRow);
    searchInput.type = 'text';
    searchInput.placeholder = t(STASH.searchPlaceholder);
    searchInput.setAttribute('aria-label', t(STASH.searchLabel));
    searchInput.autocomplete = 'off';
    searchInput.spellcheck = false;
    clearButton = el('button', 'stash-search-clear', searchRow);
    clearButton.type = 'button';
    clearButton.textContent = '×';
    clearButton.setAttribute('aria-label', t(STASH.clearSearch));
    clearButton.tabIndex = -1;
    const filtersRow: HTMLDivElement = el('div', 'stash-filters', tools);
    for (const option of STASH_FILTERS) {
      const button: HTMLButtonElement = el('button', `stash-filter ${option.id}`, filtersRow);
      button.type = 'button';
      button.textContent = t(option.label);
      button.classList.toggle('active', option.id === rarityFilter);
      button.addEventListener('click', (): void => {
        if (rarityFilter === option.id) return;
        rarityFilter = option.id;
        for (const [id, entry] of filterButtons) entry.classList.toggle('active', id === rarityFilter);
        applyFilter();
      });
      filterButtons.set(option.id, button);
    }
  }

  const scroll: HTMLDivElement = el('div', 'stash-scroll', element);
  const fade: ScrollFade = watchScrollFade(scroll);
  const shelf: HTMLDivElement = el('div', 'trade-shelf top', scroll);
  const grid: HTMLDivElement = el('div', 'inv-grid stash-grid', shelf);
  const empty: HTMLDivElement = label('shelf-empty', '', shelf);
  const card: ShelfCard = createShelfCard(element, context);
  const places: HTMLElement[] = [];
  const cells: ItemCell[] = Array.from({ length: porter ? context.api.world.content.trade.porter.capacity : context.api.world.content.trade.stashSize }, (_: unknown, index: number): ItemCell => {
    const view: ItemCell = createItemCell(context, grid, (): string => promptText(context.api.touch, use(t(STASH.hint))), (): boolean => context.api.touch);
    const take = (): void => {
      if (view.current === null) return;
      context.tooltip.hide();
      context.api.send({ type: 'trade', action: porter ? { type: 'take_satchel', uid: view.current.uid } : { type: 'unstash', index } });
    };
    const handTo = (x: number, y: number): BagHandOff | null => {
      const pack: PackSpot | null = view.current === null ? null : packAt(x, y);
      if (pack === null) return null;
      return {
        target: pack.target,
        word: t(STASH.packWord),
        take: (): void => {
          context.api.send({ type: 'trade', action: pack.slot === null ? { type: 'unstash', index } : { type: 'unstash_at', index, inventoryIndex: pack.slot } });
        },
      };
    };
    const drag: BagDragHandle | null = porter
      ? null
      : attachBagDrag({
          root: parent,
          panel: element,
          cell: view.cell,
          item: view.item,
          places,
          canDrag: (): boolean => view.current !== null,
          canLeave: (): boolean => view.current !== null,
          started: (): void => {
            context.tooltip.hide();
          },
          moved: (to: number): void => {
            if (view.current !== null) context.api.send({ type: 'trade', action: { type: 'arrange_stash', from: index, to } });
          },
          receiver: handTo,
        });
    if (!porter) view.cell.dataset['stashSlot'] = String(index);
    places.push(view.cell);
    view.cell.addEventListener('click', (event: MouseEvent): void => {
      if (drag?.consumeClick() === true) return;
      if (!porter && event.shiftKey && view.current !== null && context.api.linkItem !== undefined) {
        context.tooltip.hide();
        if (!context.api.linkItem(view.current)) retrigger(view.cell, 'deny');
        return;
      }
      if (context.api.touch && view.current === null) askForBag(view.cell);
      else if (context.api.touch) card.read(view, String(index), { name: t(STASH.packWord), refusal: (): null => null, run: take });
      else take();
    });
    view.cell.addEventListener('contextmenu', take);
    return view;
  });

  const markPointed = (): void => {
    for (const view of cells) view.cell.classList.toggle('pointed', view.current !== null && context.api.pointed?.has(view.current.uid) === true);
  };
  context.api.pointed?.watch(markPointed);
  let seen: boolean = false;
  const bringPointed = (): void => {
    const open: boolean = element.classList.contains('open');
    const first: HTMLElement | undefined = open && !seen ? cells.find((view: ItemCell): boolean => view.cell.classList.contains('pointed'))?.cell : undefined;
    if (first !== undefined) {
      const below: number = first.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      if (below < 0 || below + first.offsetHeight > scroll.clientHeight) scroll.scrollTop += below - scroll.clientHeight / 2;
    }
    seen = open;
  };

  const applyFilter = (): void => {
    const world: World = context.api.world;
    const storage = porter ? world.satchel : world.stash;
    const filtering: boolean = !porter && (query.trim() !== '' || rarityFilter !== 'all');
    grid.classList.toggle('filtering', filtering);
    let used: number = 0;
    let shown: number = 0;
    for (const [index, view] of cells.entries()) {
      const item: ItemInstance | null = storage[index] ?? null;
      if (item !== null) used += 1;
      const matched: boolean = filtering && item !== null && matchesStashFilter(world.content, item, query, rarityFilter);
      if (matched) shown += 1;
      view.cell.classList.toggle('dimmed', filtering && !matched);
      view.cell.classList.toggle('matched', matched);
    }
    const text: string = filtering
      ? t('{shown} shown · {used} / {total}', { shown, used, total: storage.length })
      : `${used} / ${storage.length}`;
    setText(tally, text, true);
    const words: string | null = porter ? null : emptyWords(used, filtering, shown, context.api.touch);
    if (words !== null) setText(empty, words, false);
    setClass(empty, 'shown', words !== null);
  };

  if (searchInput !== null && clearButton !== null) {
    const input: HTMLInputElement = searchInput;
    const clear: HTMLButtonElement = clearButton;
    const showClear = (): void => {
      clear.classList.toggle('shown', query !== '');
      clear.tabIndex = query === '' ? -1 : 0;
    };
    input.addEventListener('input', (): void => {
      query = input.value;
      showClear();
      applyFilter();
    });
    input.addEventListener('keydown', (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && input.value !== '') {
        event.preventDefault();
        event.stopPropagation();
        input.value = '';
        query = '';
        showClear();
        applyFilter();
      }
    });
    clear.addEventListener('click', (): void => {
      input.value = '';
      query = '';
      showClear();
      applyFilter();
      input.focus();
    });
  }

  return {
    element,
    refresh(): void {
      const world: World = context.api.world;
      const storage = porter ? world.satchel : world.stash;
      if (status !== null && hire !== null) {
        const active: boolean = world.porterUntil > world.now;
        setClass(hire, 'away', active);
        hire.disabled = active;
        setText(status, active ? t('On duty · {minutes} min left', { minutes: Math.ceil((world.porterUntil - world.now) / 60000) }) : t('Off duty'), true);
      }
      let changed: boolean = false;
      for (const [index, view] of cells.entries()) {
        if (showItem(context, view, storage[index] ?? null)) changed = true;
      }
      card.check();
      if (changed) markPointed();
      bringPointed();
      applyFilter();
      if (changed) {
        context.tooltip.hide();
        fade.update();
      }
    },
  };
}
