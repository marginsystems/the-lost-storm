import type { ItemSlot, NpcDef, RarityDef } from '../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { itemName, rarityOf } from '../../sim/items.ts';
import { findLedger, itemAt } from '../../sim/world/purse.ts';
import type { ItemSpot } from '../../sim/world/purse.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import type { AuctionFlow, AuctionState } from '../auction/auction-flow.ts';
import type { AuctionTab, ShownItems } from '../auction/auction-model.ts';
import { AUCTION_TABS, choiceFilter, createShownItems, listedLine, listingSub, parseLevel, parsePrice, proceeds, SORTS, suggestionLine, TAB_NAMES, termsLine } from '../auction/auction-model.ts';
import type { AuctionRules, AuctionSort, Listing, PriceBasis } from '../backend/auction-api.ts';
import type { HudContext, PanelView } from './context.ts';
import type { HeldLine } from './auction-layout.ts';
import { heldLine } from './auction-layout.ts';
import { key, t, tn } from '../../sim/text/translate.ts';
import { el, label, retrigger, setClass, setData, setText, setVar, tick } from './dom.ts';
import type { Dropdown, DropdownChoice } from './dropdown.ts';
import { createDropdown } from './dropdown.ts';
import { createAuctionStash } from './auction-stash.ts';
import type { AuctionStash } from './auction-stash.ts';
import { createPublicSales, createSalesHistory } from './auction-sales.ts';
import type { PublicSales, SalesHistory } from './auction-sales.ts';
import { coins, leave, LOADING_TEXT, settleRow, shown } from './auction-rows.ts';
import { isShort } from './gold-short.ts';
import type { ItemCell } from './item-cell.ts';
import { createItemCell, showItem } from './item-cell.ts';
import { shownTitle } from './npc-title.ts';
import type { PurseCount } from './purse-count.ts';
import { createPurseCount } from './purse-count.ts';
import { domRows, placeRows } from './row-order.ts';
import type { ScrollFade } from './scroll-fade.ts';
import { watchScrollFade } from './scroll-fade.ts';

const AUCTION_PANEL = {
  anyLabel: key('Any'),
  sortLabels: { price: key('Lowest price'), newest: key('Newest') },
  emptyBrowse: key('Nothing is listed that fits.'),
  emptyMine: key('You have nothing listed.'),
  loading: LOADING_TEXT,
  closedBody: key('Come back when the house is open.'),
  buy: key('Buy'),
  sure: key('Confirm'),
  cancel: key('Cancel'),
  list: key('List'),
  collect: key('Collect'),
  prev: key('Previous'),
  next: key('Next'),
  stash: key('From your stash'),
  pickHint: key('Pick an item from your bags or stash to sell.'),
  noSeller: key('Someone'),
  history: key('Closed sales'),
  recent: key('Recent sales'),
} as const;

const SLOT_NAMES: Readonly<Record<ItemSlot, string>> = { weapon: key('Weapon'), head: key('Head'), chest: key('Chest'), hands: key('Hands'), legs: key('Legs'), feet: key('Feet'), charm: key('Charm') };

interface Row {
  readonly element: HTMLElement;
  readonly cell: ItemCell;
  readonly name: HTMLElement;
  readonly sub: HTMLElement;
  readonly price: HTMLElement;
  readonly act: HTMLButtonElement;
  listing: Listing;
}

function waitingLine(gold: number, count: number): string {
  if (gold > 0 && count > 0) return tn('Waiting for you: {gold} gold and {count} item', 'Waiting for you: {gold} gold and {count} items', count, { gold });
  if (gold > 0) return t('Waiting for you: {gold} gold', { gold });
  if (count > 0) return tn('Waiting for you: {count} item', 'Waiting for you: {count} items', count);
  return t('Nothing is waiting for you.');
}

function picker(parent: HTMLElement, layer: HTMLElement, host: HTMLElement, name: string, choices: readonly DropdownChoice[], onChange: (value: string) => void): Dropdown {
  const holder: HTMLDivElement = el('div', 'auction-field', parent);
  label('auction-field-name', name, holder);
  return createDropdown(holder, { layer, host, name, choices, value: choices[0]?.value ?? '', onChange });
}

function numberField(parent: HTMLElement, name: string, hint: string): HTMLInputElement {
  const holder: HTMLLabelElement = el('label', 'auction-field', parent);
  label('auction-field-name', name, holder);
  const input: HTMLInputElement = el('input', 'auction-input narrow', holder);
  input.inputMode = 'numeric';
  input.placeholder = hint;
  input.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.code !== 'Escape') event.stopPropagation();
  });
  return input;
}

function actButton(parent: HTMLElement, ask: string, sure: string | null): HTMLButtonElement {
  const button: HTMLButtonElement = el('button', 'auction-act', parent);
  button.type = 'button';
  label('act-face act-ask', ask, button);
  if (sure !== null) label('act-face act-sure', sure, button);
  return button;
}

export function createAuctionPanel(parent: HTMLElement, context: HudContext): PanelView {
  const flow: AuctionFlow | null = context.api.auction;
  const items: ShownItems = createShownItems();
  const element: HTMLDivElement = el('div', 'hud-panel right beside trade-panel auction-panel', parent);
  element.dataset['bagReceiver'] = 'auction';
  element.dataset['tab'] = 'Auction';
  element.addEventListener('contextmenu', (event: MouseEvent): void => {
    event.preventDefault();
  });
  const head: HTMLDivElement = el('div', 'trade-head', element);
  const naming: HTMLDivElement = el('div', 'trade-naming', head);
  const title: HTMLDivElement = label('panel-title', '', naming);
  const role: HTMLDivElement = label('trade-role', '', naming);
  const goldText: HTMLElement = coins(head, 'trade-gold');
  const gold: PurseCount = createPurseCount(goldText.parentElement ?? head, goldText, true);

  const tabs: HTMLDivElement = el('div', 'auction-tabs', element);
  const mark: HTMLDivElement = el('div', 'auction-tab-mark', tabs);
  const tabButtons: Map<AuctionTab, HTMLButtonElement> = new Map<AuctionTab, HTMLButtonElement>();
  for (const tab of AUCTION_TABS) {
    const button: HTMLButtonElement = el('button', 'auction-tab', tabs);
    button.type = 'button';
    button.textContent = t(TAB_NAMES[tab]);
    button.addEventListener('click', (): void => flow?.setTab(tab));
    tabButtons.set(tab, button);
  }
  const lineHolder: HTMLDivElement = el('div', 'auction-line', element);
  const line: HTMLDivElement = label('auction-line-text', '', lineHolder);
  const views: HTMLDivElement = el('div', 'auction-views', element);
  views.addEventListener('transitionend', (event: TransitionEvent): void => {
    if (event.target === views && event.propertyName === 'height') views.style.removeProperty('height');
  });
  const closed: HTMLDivElement = el('div', 'auction-view auction-closed', views);
  label('auction-empty', t(AUCTION_PANEL.closedBody), closed);

  if (flow === null) {
    shown(closed, true);
    tabs.classList.add('closed');
  }

  const browseView: HTMLDivElement = el('div', 'auction-view', views);
  const filters: HTMLDivElement = el('div', 'auction-filters', browseView);
  const any: DropdownChoice = { value: '', label: t(AUCTION_PANEL.anyLabel) };
  picker(filters, parent, element, t('Slot'), [any, ...ITEM_SLOTS.map((each: ItemSlot): DropdownChoice => ({ value: each, label: t(SLOT_NAMES[each]) }))], (value: string): void => {
    flow?.filter(choiceFilter('slot', value));
  });
  picker(filters, parent, element, t('Rarity'), [any, ...context.api.world.content.rarities.map((each: RarityDef): DropdownChoice => ({ value: each.id, label: each.name }))], (value: string): void => {
    flow?.filter(choiceFilter('rarity', value));
  });
  const minLevel: HTMLInputElement = numberField(filters, t('Level'), t('from'));
  const maxLevel: HTMLInputElement = numberField(filters, '', t('to'));
  const maxPrice: HTMLInputElement = numberField(filters, t('Price'), t('up to'));
  picker(filters, parent, element, t('Sort'), SORTS.map((each: AuctionSort): DropdownChoice => ({ value: each, label: t(AUCTION_PANEL.sortLabels[each]) })), (value: string): void => {
    flow?.filter(choiceFilter('sort', value));
  });
  const browseRows: HTMLDivElement = el('div', 'auction-rows', browseView);
  const browseFade: ScrollFade = watchScrollFade(browseRows);
  const browseEmpty: HTMLDivElement = label('auction-empty', '', browseView);
  const pager: HTMLDivElement = el('div', 'auction-pager', browseView);
  const prev: HTMLButtonElement = actButton(pager, t(AUCTION_PANEL.prev), null);
  const pageText: HTMLDivElement = label('auction-page', '', pager);
  const next: HTMLButtonElement = actButton(pager, t(AUCTION_PANEL.next), null);

  const sellView: HTMLDivElement = el('div', 'auction-view', views);
  const picked: HTMLDivElement = el('div', 'auction-picked', sellView);
  const pickedCell: ItemCell = createItemCell(context, picked, (): string => '');
  pickedCell.cell.classList.add('big');
  const pickedText: HTMLDivElement = el('div', 'auction-picked-text', picked);
  const pickedName: HTMLDivElement = label('auction-row-name', '', pickedText);
  const pickedSub: HTMLDivElement = label('auction-row-sub', '', pickedText);
  const pricing: HTMLDivElement = el('div', 'auction-pricing', sellView);
  const price: HTMLInputElement = numberField(pricing, t('Price'), t('gold'));
  const listButton: HTMLButtonElement = actButton(pricing, t(AUCTION_PANEL.list), null);
  const source: HTMLDivElement = label('auction-source', '', sellView);
  const termsRow: HTMLDivElement = el('div', 'auction-terms-row', sellView);
  const terms: HTMLDivElement = label('auction-terms', '', termsRow);
  const listedCount: HTMLDivElement = label('auction-count', '', termsRow);
  let filledFrom: PriceBasis | null = null;
  label('panel-subtitle', t(AUCTION_PANEL.stash), sellView);
  const stash: AuctionStash = createAuctionStash(sellView, element, context, flow);

  const mineView: HTMLDivElement = el('div', 'auction-view', views);
  const waiting: HTMLDivElement = el('div', 'auction-waiting', mineView);
  const waitingText: HTMLDivElement = label('auction-waiting-text', '', waiting);
  const collect: HTMLButtonElement = actButton(waiting, t(AUCTION_PANEL.collect), null);
  const mineTitle: HTMLDivElement = label('panel-subtitle', '', mineView);
  const mineRows: HTMLDivElement = el('div', 'auction-rows', mineView);
  const mineFade: ScrollFade = watchScrollFade(mineRows);
  const mineEmpty: HTMLDivElement = label('auction-empty', t(AUCTION_PANEL.emptyMine), mineView);
  const history: HTMLDivElement = el('div', 'auction-history', mineView);
  label('panel-subtitle', t(AUCTION_PANEL.history), history);
  const historyRows: HTMLDivElement = el('div', 'auction-rows', history);
  const historyFade: ScrollFade = watchScrollFade(historyRows);

  const salesView: HTMLDivElement = el('div', 'auction-view', views);
  label('panel-subtitle', t(AUCTION_PANEL.recent), salesView);
  const salesRows: HTMLDivElement = el('div', 'auction-rows auction-public', salesView);
  const salesFade: ScrollFade = watchScrollFade(salesRows);
  const salesEmpty: HTMLDivElement = label('auction-empty', t(AUCTION_PANEL.loading), salesView);

  const bodies: Readonly<Record<AuctionTab, HTMLElement>> = { browse: browseView, sell: sellView, mine: mineView, history: salesView };
  const viewFades: readonly ScrollFade[] = Object.values(bodies).map((body: HTMLElement): ScrollFade => watchScrollFade(body));

  minLevel.addEventListener('change', (): void => flow?.filter({ minLevel: parseLevel(minLevel.value) }));
  maxLevel.addEventListener('change', (): void => flow?.filter({ maxLevel: parseLevel(maxLevel.value) }));
  maxPrice.addEventListener('change', (): void => flow?.filter({ maxPrice: parsePrice(maxPrice.value, null) }));
  prev.addEventListener('click', (): void => flow?.turn(-1));
  next.addEventListener('click', (): void => flow?.turn(1));
  price.addEventListener('input', (): void => flow?.setPrice(price.value));
  listButton.addEventListener('click', (): void => void flow?.list());
  collect.addEventListener('click', (): void => void flow?.collect());

  const makeRow = (holder: HTMLElement, listing: Listing, verb: string, sure: string | null, onAct: (row: Row) => void): Row => {
    const row: HTMLDivElement = el('div', 'auction-row', holder);
    settleRow(row);
    const cell: ItemCell = createItemCell(context, row, (): string => '');
    const text: HTMLDivElement = el('div', 'auction-row-text', row);
    const name: HTMLDivElement = label('auction-row-name', '', text);
    const sub: HTMLDivElement = label('auction-row-sub', '', text);
    const cost: HTMLElement = coins(row, 'auction-row-price');
    const act: HTMLButtonElement = actButton(row, verb, sure);
    const view: Row = { element: row, cell, name, sub, price: cost, act, listing };
    act.addEventListener('click', (): void => onAct(view));
    return view;
  };

  const browseKept: Map<string, Row> = new Map<string, Row>();
  const mineKept: Map<string, Row> = new Map<string, Row>();
  const historyList: SalesHistory = createSalesHistory(context, items, history, historyRows);
  const publicList: PublicSales = createPublicSales(context, items, salesRows, salesEmpty);

  const sync = (holder: HTMLElement, kept: Map<string, Row>, listings: readonly Listing[], build: (listing: Listing) => Row): void => {
    const wanted: Set<string> = new Set<string>(listings.map((listing: Listing): string => listing.id));
    for (const [id, row] of kept) {
      if (wanted.has(id)) continue;
      kept.delete(id);
      leave(row);
    }
    const placed: HTMLElement[] = [];
    for (const listing of listings) {
      const row: Row = kept.get(listing.id) ?? build(listing);
      row.listing = listing;
      kept.set(listing.id, row);
      placed.push(row.element);
    }
    placeRows(domRows(holder, 'leaving'), placed);
  };

  const fill = (row: Row, world: World, sub: string): void => {
    const item: ItemInstance = items.shown(row.listing.item);
    showItem(context, row.cell, item);
    setText(row.name, itemName(world.content, item), false);
    setVar(row.name, '--rarity', rarityOf(world.content, item).color);
    setText(row.sub, sub, false);
    setText(row.price, String(row.listing.price), true);
  };

  const sellerOf = (listing: Listing): string => (listing.yours ? t('You') : (listing.seller ?? t(AUCTION_PANEL.noSeller)));

  const renderBrowse = (state: AuctionState, world: World): void => {
    const listings: readonly Listing[] = state.page?.listings ?? [];
    sync(browseRows, browseKept, listings, (listing: Listing): Row =>
      makeRow(browseRows, listing, t(AUCTION_PANEL.buy), t(AUCTION_PANEL.sure), (row: Row): void => {
        if (flow === null || row.listing.yours) return;
        if (isShort(row.listing.price, context.api.world.player.gold)) {
          retrigger(row.act, 'deny');
          gold.refuse();
        }
        if (flow.state().confirm === row.listing.id) void flow.buy(row.listing.id);
        else flow.ask(row.listing.id);
      }),
    );
    for (const row of browseKept.values()) {
      fill(row, world, t('Level {level} · {seller}', { level: row.listing.item.level, seller: sellerOf(row.listing) }));
      row.act.classList.toggle('confirming', state.confirm === row.listing.id);
      row.act.classList.toggle('busy', state.work === 'buy' && state.confirm === null);
      row.act.disabled = row.listing.yours || state.work !== null;
      const short: boolean = !row.listing.yours && isShort(row.listing.price, world.player.gold);
      row.act.classList.toggle('short', short);
      row.price.parentElement?.classList.toggle('short', short);
    }
    setText(browseEmpty, state.page === null || state.loading ? t(AUCTION_PANEL.loading) : t(AUCTION_PANEL.emptyBrowse), false);
    shown(browseEmpty, listings.length === 0);
    setText(pageText, t('Page {page}', { page: state.filters.page }), true);
    prev.disabled = state.filters.page <= 1;
    next.disabled = state.page?.more !== true;
    browseRows.classList.toggle('loading', state.loading);
  };

  const renderSell = (state: AuctionState, world: World, rules: AuctionRules | null): void => {
    const spot: ItemSpot | null = state.picked === null ? null : findLedger(world, state.picked);
    const item: ItemInstance | null = spot === null ? null : itemAt(world, spot);
    showItem(context, pickedCell, item);
    setText(pickedName, item === null ? t(AUCTION_PANEL.pickHint) : itemName(world.content, item), true);
    setVar(pickedName, '--rarity', item === null ? 'var(--text-dim)' : rarityOf(world.content, item).color);
    const asked: number | null = parsePrice(state.price, rules);
    const sub: HeldLine = heldLine(item === null ? null : asked === null ? t('Level {level}', { level: item.level }) : t('Level {level} · you get {gold} gold', { level: item.level, gold: proceeds(asked, rules) }), pickedSub.textContent);
    setText(pickedSub, sub.text, sub.shown);
    shown(pickedSub, sub.shown);
    const filled: boolean = state.suggested !== null && state.suggested !== filledFrom;
    filledFrom = state.suggested;
    if (price.value !== state.price && (filled || document.activeElement !== price)) {
      price.value = state.price;
      tick(price);
    }
    const suggestion: HeldLine = heldLine(state.suggested !== null && item !== null ? suggestionLine(state.suggested) : null, source.textContent);
    setText(source, suggestion.text, source.classList.contains('shown'));
    shown(source, suggestion.shown);
    const full: boolean = flow?.full() === true;
    const blocked: boolean = item === null || state.work !== null || full;
    if (listButton.disabled !== blocked) listButton.disabled = blocked;
    setClass(listButton, 'busy', state.work === 'list');
    setText(terms, rules === null ? '' : termsLine(rules), false);
    const count: HeldLine = heldLine(rules !== null && state.mine !== null ? listedLine(flow?.openCount() ?? 0, rules) : null, listedCount.textContent);
    setText(listedCount, count.text, listedCount.classList.contains('shown'));
    shown(listedCount, count.shown);
    setClass(listedCount, 'full', full);
    stash.render(world, state.picked);
  };

  const renderMine = (state: AuctionState, world: World, rules: AuctionRules | null): void => {
    const listings: readonly Listing[] = state.mine?.listings ?? [];
    sync(mineRows, mineKept, listings, (listing: Listing): Row =>
      makeRow(mineRows, listing, t(AUCTION_PANEL.cancel), null, (row: Row): void => {
        if (flow !== null) void flow.cancel(row.listing.id);
      }),
    );
    const now: number = Date.now();
    for (const row of mineKept.values()) {
      fill(row, world, listingSub(row.listing, now));
      row.act.disabled = state.work !== null;
      row.act.classList.toggle('busy', state.work === 'cancel');
    }
    shown(mineEmpty, listings.length === 0);
    setText(mineTitle, rules === null ? t('Your listings') : t('Your listings {count} / {max}', { count: listings.length, max: rules.maxListings }), true);
    const held = state.mine?.waiting ?? null;
    const count: number = held?.items.length ?? 0;
    const heldGold: number = held === null ? 0 : held.gold;
    setText(waitingText, waitingLine(heldGold, count), true);
    collect.disabled = (heldGold <= 0 && count <= 0) || state.work !== null;
    collect.classList.toggle('busy', state.work === 'collect');
    historyList.render(state, world);
  };

  let seen: number = -1;
  let shownTab: AuctionTab | null = null;
  let wasClosed: boolean = false;

  const settleHeight = (first: boolean, change: () => void): void => {
    if (first || !element.classList.contains('open')) {
      change();
      return;
    }
    const from: number = views.getBoundingClientRect().height;
    views.style.removeProperty('height');
    change();
    const to: number = views.getBoundingClientRect().height;
    if (Math.abs(to - from) < 1) return;
    views.style.height = `${from}px`;
    views.getBoundingClientRect();
    views.style.height = `${to}px`;
  };

  const placeMark = (tab: AuctionTab): void => {
    const button: HTMLButtonElement | undefined = tabButtons.get(tab);
    if (button === undefined) return;
    mark.style.setProperty('--mark-x', `${button.offsetLeft}px`);
    mark.style.setProperty('--mark-w', `${button.offsetWidth}px`);
  };

  return {
    element,
    refresh(): void {
      const world: World = context.api.world;
      const owner: string | null = world.service?.kind === 'auction' ? world.service.owner : null;
      const npc: NpcDef | null = owner === null ? null : (world.content.npcs.get(owner) ?? null);
      if (npc !== null) {
        setText(title, npc.name, false);
        setText(role, shownTitle(npc), false);
      }
      const change: number = gold.show(Math.round(world.player.gold), element.classList.contains('open'));
      if (change !== 0) context.api.playCoins(change > 0);
      if (flow === null) return;
      const state: AuctionState = flow.state();
      const rules: AuctionRules | null = flow.rules();
      if (shownTab !== state.tab || wasClosed !== state.closed) {
        const first: boolean = shownTab === null;
        shownTab = state.tab;
        wasClosed = state.closed;
        settleHeight(first, (): void => {
          for (const tab of AUCTION_TABS) {
            shown(bodies[tab], !state.closed && tab === state.tab);
            tabButtons.get(tab)?.classList.toggle('active', tab === state.tab);
          }
          shown(closed, state.closed);
          tabs.classList.toggle('closed', state.closed);
        });
        placeMark(state.tab);
      }
      if (seen !== flow.revision()) {
        seen = flow.revision();
        const status: HeldLine = heldLine(state.line?.text ?? null, line.textContent);
        if (status.shown) setData(lineHolder, 'tone', state.line?.tone ?? 'note');
        setText(line, status.text, status.shown);
        shown(lineHolder, status.shown);
        settleHeight(false, (): void => {
          renderBrowse(state, world);
          renderMine(state, world, rules);
          publicList.render(state, world);
        });
        browseFade.update();
        mineFade.update();
        historyFade.update();
        salesFade.update();
        for (const fade of viewFades) fade.update();
      }
      renderSell(state, world, rules);
      if (state.tab === 'mine') for (const row of mineKept.values()) setText(row.sub, listingSub(row.listing, Date.now()), false);
      if (state.tab === 'history') publicList.refreshAges();
    },
  };
}
