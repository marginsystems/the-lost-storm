import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { Content, ItemBaseDef, ItemSlot } from '../../sim/content/types.ts';
import { itemName, rarityOf, slotName } from '../../sim/items.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { exchange } from '../backend/api.ts';
import type { Answer } from '../backend/api.ts';
import { AUCTION_API, filterQuery, readMarketPage, readPublicSales } from '../backend/auction-api.ts';
import type { AuctionSort, Listing, ListingPage, PublicSale } from '../backend/auction-api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { button, icon, inspect, link, node } from './view.ts';
import { filteredSales } from './sales.ts';
import { gearBrowser } from './browser.ts';
import type { GearBrowser } from './browser.ts';

type Offer = Listing | PublicSale;

function priceField(): HTMLInputElement {
  const input: HTMLInputElement = node('input');
  input.inputMode = 'numeric';
  input.placeholder = 'Max gold';
  input.setAttribute('aria-label', input.placeholder);
  input.maxLength = 7;
  return input;
}

export function market(root: HTMLElement, content: Content): void {
  const server: ServerUrl = readServerUrl(import.meta.env.VITE_SERVER_URL);
  if (server.kind !== 'ok') {
    root.append(node('p', 'The market is offline in this build.'), link('Explore the Armory →', '/armory/'));
    return;
  }
  const url: string = server.url;
  const base: ItemBaseDef | undefined = content.itemBases.get(new URLSearchParams(location.search).get('base') ?? '');
  const browser: GearBrowser = gearBrowser(root, '← Back to results');
  const { status, pages, grid, list, panel, filters } = browser;
  const tabs: HTMLElement = node('div', '', 'tabs');
  const refreshButton: HTMLButtonElement = button('Refresh', (): void => { void refresh(true); });
  refreshButton.className = 'reload';
  refreshButton.setAttribute('aria-label', 'Refresh');
  browser.bar.prepend(tabs);
  browser.bar.append(refreshButton);
  const price: HTMLInputElement = priceField();
  let maxPrice: number | null = null;
  let page: number = 1;
  let sort: AuctionSort = 'price';
  let slot: ItemSlot | null = null;
  let rarity: string | null = null;
  let sales: boolean = false;
  let saleSort: AuctionSort = 'newest';
  let active: string = '';
  let request: AbortController | null = null;
  if (base !== undefined) browser.bar.after(link(`${base.name} · Clear item filter ×`, '/auction/'));

  function show(offers: readonly Offer[], more: boolean, preserve: boolean): void {
    const position: number = preserve ? list.scrollTop : 0;
    const reading: number = preserve ? panel.scrollTop : 0;
    list.replaceChildren();
    panel.replaceChildren();
    pages.replaceChildren();
    grid.hidden = offers.length === 0;
    status.textContent = offers.length === 0 ? 'No matching trades.' : `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const previous: string = active;
    const selected: string | undefined = offers.find((entry): boolean => entry.id === active)?.id ?? offers[0]?.id;
    for (const offer of offers) {
      const gear: ItemBaseDef | undefined = content.itemBases.get(offer.item.base);
      if (gear === undefined) continue;
      const item: ItemInstance = { ...offer.item, uid: 0, ledger: offer.item.id };
      const gold: string = `${offer.price.toLocaleString()} gold`;
      const date: string = 'soldAt' in offer ? `Sold ${new Date(offer.soldAt).toLocaleDateString()}` : `Listed ${new Date(offer.listedAt).toLocaleDateString()}`;
      const select = (): void => {
        list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
        pick.setAttribute('aria-pressed', 'true');
        active = offer.id;
        const sale: HTMLElement = node('div', '', 'sale');
        sale.append(node('b', gold), node('small', `${date} · ${offer.seller ?? 'Unknown seller'}`));
        panel.replaceChildren(sale, inspect(content, gear, item, true));
      };
      const pick: HTMLButtonElement = button('', (): void => { select(); browser.open(); }, false);
      const name: HTMLElement = node('span', itemName(content, item));
      const grade: string = item.unidentified === true ? 'Unidentified' : rarityOf(content, item).name;
      name.append(node('small', `${grade} · Lv ${item.level}`));
      const cost: HTMLElement = node('b', gold);
      pick.append(icon(gear), name, cost);
      list.append(pick);
      if (offer.id === selected) select();
    }
    list.scrollTop = position;
    panel.scrollTop = selected === previous ? reading : 0;
    if (!sales && (more || page > 1)) {
      const prev: HTMLButtonElement = button('Prev', (): void => { page -= 1; void refresh(); });
      prev.disabled = page <= 1;
      pages.append(prev);
      pages.append(node('span', String(page)));
      const next: HTMLButtonElement = button('Next', (): void => { page += 1; void refresh(); });
      next.disabled = !more || page >= 100;
      pages.append(next);
    }
  }

  async function refresh(preserve: boolean = false): Promise<void> {
    request?.abort();
    const controller: AbortController = new AbortController();
    request = controller;
    const timer: number = window.setTimeout((): void => controller.abort(), 10000);
    grid.inert = true;
    pages.inert = true;
    grid.setAttribute('aria-busy', 'true');
    status.textContent = 'Updating…';
    const query: URLSearchParams = new URLSearchParams(filterQuery({ slot, rarity, sort, maxPrice, page, minLevel: null, maxLevel: null }));
    if (base !== undefined) query.set('base', base.id);
    const path: string = sales ? AUCTION_API.salesPath : `/v1/auction/public?${query.toString()}`;
    const response: Answer | null = await exchange(fetch, url + path, { method: 'GET', credentials: 'omit', cache: 'no-store', signal: controller.signal });
    window.clearTimeout(timer);
    if (request !== controller) return;
    grid.setAttribute('aria-busy', 'false');
    grid.inert = false;
    pages.inert = false;
    if (response?.status === 200) {
      if (sales) {
        const sold: PublicSale[] | null = readPublicSales(content, response.body);
        if (sold !== null) {
          show(filteredSales(content, sold, { base: base?.id ?? null, slot, rarity, maxPrice, sort: saleSort }), false, preserve);
          return;
        }
      } else {
        const live: ListingPage | null = readMarketPage(content, response.body);
        if (live !== null) {
          show(live.listings, live.more, preserve);
          return;
        }
      }
    }
    grid.hidden = true;
    if (page > 1) pages.replaceChildren(button('First page', reset));
    else pages.replaceChildren();
    status.textContent = response?.status === 429 ? 'Try again in a minute.' : 'Trade data unavailable. Refresh to retry.';
  }

  const apply = (): void => {
    const value: number = Number(price.value);
    if (price.value !== '' && (!Number.isSafeInteger(value) || value < 1 || value > 1000000)) {
      price.setAttribute('aria-invalid', 'true');
      price.focus();
      status.textContent = 'Use 1–1,000,000 gold.';
      return;
    }
    price.removeAttribute('aria-invalid');
    browser.closeFilters();
    maxPrice = price.value === '' ? null : value;
    reset();
  };
  price.addEventListener('input', (): void => price.removeAttribute('aria-invalid'));
  price.addEventListener('keydown', (event: KeyboardEvent): void => { if (event.key === 'Enter') apply(); });

  function reset(): void {
    page = 1;
    tabs.replaceChildren(button('Listings', (): void => { sales = false; reset(); }, !sales), button('Recent sales', (): void => { sales = true; reset(); }, sales));
    const slots: HTMLElement = node('div', '', 'slots');
    const grades: HTMLElement = node('div', '', 'grades');
    slots.append(button('All slots', (): void => { slot = null; reset(); }, slot === null));
    for (const id of ITEM_SLOTS) slots.append(button(slotName(id), (): void => { slot = id; reset(); }, slot === id));
    grades.append(button('All rarities', (): void => { rarity = null; reset(); }, rarity === null));
    for (const r of content.rarities) grades.append(button(r.name, (): void => { rarity = r.id; reset(); }, rarity === r.id));
    const order: HTMLElement = node('div', '', 'order');
    const selectedSort: AuctionSort = sales ? saleSort : sort;
    const choose = (method: AuctionSort): void => {
      if (sales) saleSort = method;
      else sort = method;
      reset();
    };
    order.append(button('Cheapest', (): void => choose('price'), selectedSort === 'price'), button('Newest', (): void => choose('newest'), selectedSort === 'newest'));
    const budget: HTMLElement = node('div', '', 'budget');
    budget.append(price, button('Apply', apply));
    budget.append(node('small', 'Use 1–1,000,000 gold.'));
    filters.replaceChildren();
    if (base === undefined) filters.append(slots);
    filters.append(grades, order, budget);
    browser.filterCount(Number(slot !== null) + Number(rarity !== null) + Number(maxPrice !== null) + Number(selectedSort !== (sales ? 'newest' : 'price')));
    void refresh();
  }
  reset();
}
