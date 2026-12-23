import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { Content, ItemBaseDef, ItemSlot, RarityDef } from '../../sim/content/types.ts';
import { itemName, legacyRare, rarityOf, slotName } from '../../sim/items.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { DropdownChoice } from '../hud/dropdown.ts';
import { svg } from '../hud/svg.ts';
import { exchange } from '../backend/api.ts';
import type { Answer } from '../backend/api.ts';
import { AUCTION_API, filterQuery, readMarketPage, readPublicSales } from '../backend/auction-api.ts';
import type { AuctionSort, Listing, ListingPage, PublicSale } from '../backend/auction-api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { gearBrowser } from './browser.ts';
import type { GearBrowser } from './browser.ts';
import { field, picker, segments } from './controls.ts';
import { age, extend, goldLimit } from './feed.ts';
import type { Feed } from './feed.ts';
import { crossfade, reveal, unfold } from './motion.ts';
import { prices, shortDate } from './prices.ts';
import { filteredSales } from './sales.ts';
import { button, gold, graded, icon, identity, implicitText, link, node, rolled, summaryText } from './view.ts';

const MARKET = { timeoutMs: 10000, typingMs: 350, leadRows: 8, maxDigits: 9 } as const;
const ANY: string = '';

type Mode = 'listings' | 'sales';

interface Asked {
  readonly mode: Mode;
  readonly query: string;
}

interface Offer {
  readonly id: string;
  readonly item: ItemInstance;
  readonly base: ItemBaseDef;
  readonly price: number;
  readonly seller: string | null;
  readonly at: string;
}

type Loaded = { readonly kind: 'ok'; readonly feed: Feed<Offer> } | { readonly kind: 'failed'; readonly why: string };

function offerOf(content: Content, entry: Listing | PublicSale): Offer[] {
  const base: ItemBaseDef | undefined = content.itemBases.get(entry.item.base);
  if (base === undefined) return [];
  return [{ id: entry.id, base, item: { ...entry.item, uid: 0, ledger: entry.item.id }, price: entry.price, seller: entry.seller, at: 'soldAt' in entry ? entry.soldAt : entry.listedAt }];
}

function refreshIcon(parent: HTMLElement): void {
  const drawing: SVGSVGElement = svg('svg', '', parent, { viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  svg('path', '', drawing, { d: 'M13.2 8a5.2 5.2 0 1 1-1.6-3.75M13.2 2.2v2.9h-2.9' });
}

export function market(root: HTMLElement, content: Content): void {
  const server: ServerUrl = readServerUrl(import.meta.env.VITE_SERVER_URL);
  if (server.kind !== 'ok') {
    root.append(node('p', 'The market is offline in this build.', 'note'));
    return;
  }
  const url: string = server.url;
  const only: ItemBaseDef | undefined = content.itemBases.get(new URLSearchParams(location.search).get('base') ?? '');
  const marketFor: (base: string) => HTMLElement = prices(content);
  const browser: GearBrowser = gearBrowser(root);
  const { bar, filters, list, panel } = browser;
  const sorts: Record<Mode, AuctionSort> = { listings: 'price', sales: 'newest' };
  let mode: Mode = 'listings';
  let slot: ItemSlot | null = null;
  let rarity: string | null = null;
  let maxPrice: number | null = null;
  let feed: Feed<Offer> = { rows: [], page: 0, more: false };
  let rows: HTMLElement = node('div', '', 'rows');
  let active: string = '';
  let listed: Asked = { mode, query: '' };
  let request: AbortController | null = null;
  let typing: number = 0;

  const heads: HTMLElement = node('div', '', 'heads cols');
  const when: HTMLElement = node('span', 'Listed', 'at');
  heads.setAttribute('aria-hidden', 'true');
  heads.append(node('span', 'Item', 'item'), node('span', 'Lv', 'lv'), node('span', 'Stats', 'stats'), node('span', 'Seller', 'seller'), when, node('span', 'Price', 'cost'));
  const stage: HTMLElement = node('div', '', 'stage');
  const late: HTMLElement = node('div', '', 'late');
  list.append(heads, late, stage);

  const ahead: IntersectionObserver = new IntersectionObserver((entries: IntersectionObserverEntry[]): void => {
    if (!entries.some((entry: IntersectionObserverEntry): boolean => entry.isIntersecting)) return;
    ahead.disconnect();
    void load(false);
  });

  const tabs = segments('View', [{ value: 'listings', label: 'Listings' }, { value: 'sales', label: 'Sales' }], mode, (value: string): void => {
    mode = value === 'sales' ? 'sales' : 'listings';
    when.textContent = mode === 'sales' ? 'Sold' : 'Listed';
    reveal(when);
    sort.select(sorts[mode]);
    void load(true);
  });
  filters.before(tabs.element);

  const rarities: readonly DropdownChoice[] = [{ value: ANY, label: 'All rarities' }, ...content.rarities.map((r: RarityDef): DropdownChoice => ({ value: r.id, label: r.name }))];
  const slots: readonly DropdownChoice[] = [{ value: ANY, label: 'All slots' }, ...ITEM_SLOTS.map((id: ItemSlot): DropdownChoice => ({ value: id, label: slotName(id) }))];
  const slotPicker = only === undefined ? picker(filters, root, 'Slot', slots, ANY, (value: string): void => {
    slot = ITEM_SLOTS.find((id: ItemSlot): boolean => id === value) ?? null;
    void load(true);
  }) : null;
  if (only !== undefined) {
    const chip: HTMLAnchorElement = link(only.name, '/auction/');
    chip.className = 'chip';
    chip.append(node('span', '×'));
    chip.setAttribute('aria-label', `${only.name}, show all items`);
    filters.append(chip);
  }
  const rarityPicker = picker(filters, root, 'Rarity', rarities, ANY, (value: string): void => {
    rarity = value === ANY ? null : value;
    void load(true);
  });
  const sort = picker(filters, root, 'Sort', [{ value: 'price', label: 'Cheapest' }, { value: 'newest', label: 'Newest' }], sorts[mode], (value: string): void => {
    sorts[mode] = value === 'newest' ? 'newest' : 'price';
    void load(true);
  });
  const price: HTMLInputElement = field('Max gold');
  price.inputMode = 'numeric';
  price.maxLength = MARKET.maxDigits;
  const limit = (): void => {
    window.clearTimeout(typing);
    const next: number | null = goldLimit(price.value);
    if (next !== null && Number(price.value.replace(/\D/g, '')) > next) price.value = String(next);
    if (next === maxPrice) return;
    maxPrice = next;
    void load(true);
  };
  price.addEventListener('input', (): void => {
    window.clearTimeout(typing);
    typing = window.setTimeout(limit, MARKET.typingMs);
  });
  price.addEventListener('keydown', (event: KeyboardEvent): void => { if (event.key === 'Enter') limit(); });
  filters.append(price);
  const reload: HTMLButtonElement = button('', (): void => { void load(true); });
  reload.className = 'reload';
  reload.setAttribute('aria-label', 'Refresh');
  refreshIcon(reload);
  bar.append(reload);

  function clear(): void {
    window.clearTimeout(typing);
    slot = null;
    rarity = null;
    maxPrice = null;
    price.value = '';
    slotPicker?.select(ANY);
    rarityPicker.select(ANY);
    void load(true);
  }

  function card(offer: Offer): HTMLElement {
    const { base, item } = offer;
    const body: HTMLElement = node('div', '', 'card');
    const deal: HTMLElement = node('div', '', 'deal');
    const from: HTMLElement = node('small', `${offer.seller ?? 'Unknown seller'} · `);
    from.append(shortDate(offer.at));
    deal.append(gold(offer.price), from);
    body.append(identity(content, base, item), deal);
    const links: HTMLElement = node('footer');
    if (item.unidentified === true) body.append(node('p', 'Identify it in game to see its stats.'));
    else {
      body.append(node('p', implicitText(content, item), 'stats'));
      if (base.slot !== null && legacyRare(item, base.slot)) body.append(node('small', 'Built-in stats of its own base. Most rares share the stats of their slot.'));
      if (base.power !== null) body.append(node('p', base.power.text, 'power'));
      if (item.affixes.length > 0) body.append(rolled(content, base, item));
      body.append(marketFor(base.id));
      links.append(link('View in Armory', `/armory/?base=${base.id}&level=${item.level}&rarity=${item.rarity}`));
    }
    if (mode === 'listings') links.append(link('Buy in the Hideout', '/play/'));
    if (links.childElementCount > 0) body.append(links);
    return body;
  }

  function select(offer: Offer, row: HTMLElement): void {
    rows.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
    row.setAttribute('aria-pressed', 'true');
    active = offer.id;
    crossfade(panel, card(offer));
  }

  function rowOf(offer: Offer, now: number): HTMLButtonElement {
    const { base, item } = offer;
    const grade: RarityDef = rarityOf(content, item);
    const row: HTMLButtonElement = button('', (): void => {
      select(offer, row);
      browser.open();
    }, false);
    row.className = 'cols';
    const name: HTMLElement = graded(itemName(content, item), grade, 'span');
    name.append(node('span', ` ${grade.name}`, 'unseen'));
    const cost: HTMLElement = gold(offer.price);
    cost.classList.add('cost');
    row.append(icon(base), name, node('span', String(item.level), 'lv'), node('span', summaryText(content, item), 'stats'), node('span', offer.seller ?? 'Unknown', 'seller'), node('span', age(offer.at, now), 'at'), cost);
    return row;
  }

  function grow(offers: readonly Offer[]): HTMLButtonElement[] {
    const now: number = Date.now();
    const added: HTMLButtonElement[] = offers.map((offer: Offer): HTMLButtonElement => rowOf(offer, now));
    rows.append(...added);
    follow();
    return added;
  }

  function ending(label: string, run: () => void): void {
    rows.querySelector('.again')?.remove();
    const again: HTMLButtonElement = button(label, (): void => {
      again.remove();
      run();
    });
    again.className = 'again';
    rows.append(again);
    reveal(again);
  }

  function follow(): void {
    rows.querySelector('.again')?.remove();
    const lead: Element | undefined = [...rows.children].at(-MARKET.leadRows) ?? rows.children[0];
    if (feed.more && lead !== undefined) ahead.observe(lead);
  }

  function note(text: string, action: string, run: () => void): void {
    const message: HTMLElement = node('div', '', 'note');
    message.append(node('p', text), button(action, run));
    root.toggleAttribute('data-bare', true);
    active = '';
    rows = message;
    crossfade(stage, message);
    browser.say(text);
  }

  function show(): void {
    if (feed.rows.length === 0) {
      const filtered: boolean = slot !== null || rarity !== null || maxPrice !== null;
      note('Nothing here right now.', filtered ? 'Clear filters' : 'Refresh', filtered ? clear : (): void => { void load(true); });
      return;
    }
    root.toggleAttribute('data-bare', false);
    rows = node('div', '', 'rows');
    const added: HTMLButtonElement[] = grow(feed.rows);
    crossfade(stage, rows);
    browser.say(`${feed.rows.length} ${mode} shown`);
    const kept: number = Math.max(0, feed.rows.findIndex((offer: Offer): boolean => offer.id === active));
    const offer: Offer | undefined = feed.rows[kept];
    const row: HTMLButtonElement | undefined = added[kept];
    if (offer === undefined || row === undefined) return;
    if (offer.id === active) row.setAttribute('aria-pressed', 'true');
    else select(offer, row);
  }

  function queryFor(page: number): string {
    const query: URLSearchParams = new URLSearchParams(filterQuery({ slot, rarity, sort: sorts[mode], maxPrice, page, minLevel: null, maxLevel: null }));
    if (only !== undefined) query.set('base', only.id);
    return query.toString();
  }

  async function ask(page: number, signal: AbortSignal): Promise<Loaded> {
    const sales: boolean = mode === 'sales';
    const path: string = sales ? AUCTION_API.salesPath : `/v1/auction/public?${queryFor(page)}`;
    const response: Answer | null = await exchange(fetch, url + path, { method: 'GET', credentials: 'omit', cache: 'no-store', signal });
    if (response?.status === 429) return { kind: 'failed', why: 'Too many requests. Try again in a minute.' };
    if (response?.status === 200 && sales) {
      const sold: PublicSale[] | null = readPublicSales(content, response.body);
      if (sold !== null) return { kind: 'ok', feed: { rows: filteredSales(content, sold, { base: only?.id ?? null, slot, rarity, maxPrice, sort: sorts.sales }).flatMap((sale: PublicSale): Offer[] => offerOf(content, sale)), page: 1, more: false } };
    } else if (response?.status === 200) {
      const live: ListingPage | null = readMarketPage(content, response.body);
      if (live !== null) return { kind: 'ok', feed: { rows: live.listings.flatMap((listing: Listing): Offer[] => offerOf(content, listing)), page, more: live.more } };
    }
    return { kind: 'failed', why: 'The auction house did not answer.' };
  }

  function warn(text: string): void {
    if (text !== '') browser.say(text);
    if (late.textContent === text) return;
    unfold(late, (): void => late.replaceChildren(...(text === '' ? [] : [node('p', text)])));
  }

  async function load(fresh: boolean): Promise<void> {
    request?.abort();
    ahead.disconnect();
    const controller: AbortController = new AbortController();
    const asked: Asked = { mode, query: queryFor(1) };
    request = controller;
    const timer: number = window.setTimeout((): void => controller.abort(), MARKET.timeoutMs);
    if (fresh) {
      stage.inert = true;
      root.toggleAttribute('data-busy', true);
    }
    const answer: Loaded = await ask(fresh ? 1 : feed.page + 1, controller.signal);
    window.clearTimeout(timer);
    if (request !== controller) return;
    request = null;
    stage.inert = false;
    root.toggleAttribute('data-busy', false);
    if (fresh && answer.kind === 'failed' && feed.rows.length > 0 && asked.mode === listed.mode) {
      warn(`${answer.why} This is the last list.`);
      if (asked.query === listed.query) follow();
      else if (feed.more) ending('Try again', (): void => { void load(true); });
      return;
    }
    if (fresh) {
      warn('');
      browser.top();
      if (answer.kind === 'ok') {
        feed = answer.feed;
        listed = asked;
        show();
      } else {
        feed = { rows: [], page: 0, more: false };
        note(answer.why, 'Retry', (): void => { void load(true); });
      }
      return;
    }
    if (answer.kind === 'failed') {
      ending('Load more', (): void => { void load(false); });
      return;
    }
    const before: number = feed.rows.length;
    feed = extend(feed, answer.feed);
    for (const row of grow(feed.rows.slice(before))) reveal(row);
  }
  void load(true);
}
