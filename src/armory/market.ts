import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { Content, ItemBaseDef, ItemSlot } from '../../sim/content/types.ts';
import { itemName, slotName } from '../../sim/items.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { exchange } from '../backend/api.ts';
import type { Answer } from '../backend/api.ts';
import { AUCTION_API, filterQuery, readMarketPage, readPublicSales } from '../backend/auction-api.ts';
import type { AuctionSort, Listing, ListingPage, PublicSale } from '../backend/auction-api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { button, icon, inspect, link, node } from './view.ts';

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
  const tabs: HTMLElement = node('div', '', 'filters');
  const filters: HTMLElement = node('div');
  const status: HTMLElement = node('p');
  status.setAttribute('role', 'status');
  const results: HTMLElement = node('div', '', 'split');
  const pages: HTMLElement = node('div', '', 'filters');
  const price: HTMLInputElement = priceField();
  let maxPrice: number | null = null;
  let page: number = 1;
  let sort: AuctionSort = 'price';
  let slot: ItemSlot | null = null;
  let rarity: string | null = null;
  let sales: boolean = false;
  let active: string = '';
  let request: AbortController | null = null;
  root.append(tabs);
  if (base !== undefined) root.append(link(`${base.name} · Clear item filter ×`, '/auction/'));
  root.append(filters, status, results, pages, node('p', 'Visit the Warden Auctioneer in the Hideout to buy or sell gear.'));

  function show(offers: readonly Offer[], more: boolean): void {
    const list: HTMLElement = node('div', '', 'catalog');
    const panel: HTMLElement = node('article');
    results.replaceChildren();
    pages.replaceChildren();
    status.textContent = offers.length === 0 ? 'No matching trades. Try different filters.' : `${sales ? 'Recent sales' : 'Live listings'} · Updated ${new Date().toLocaleTimeString()}`;
    if (offers.length > 0) results.append(list, panel);
    const selected: string | undefined = offers.find((entry): boolean => entry.id === active)?.id ?? offers[0]?.id;
    for (const offer of offers) {
      const gear: ItemBaseDef | undefined = content.itemBases.get(offer.item.base);
      if (gear === undefined) continue;
      const item: ItemInstance = { ...offer.item, uid: 0, ledger: offer.item.id };
      const gold: string = `${offer.price.toLocaleString()} gold`;
      const date: string = 'soldAt' in offer ? `Sold ${new Date(offer.soldAt).toLocaleDateString()}` : `Listed ${new Date(offer.listedAt).toLocaleDateString()}`;
      const pick: HTMLButtonElement = button('', (): void => {
        list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
        pick.setAttribute('aria-pressed', 'true');
        active = offer.id;
        panel.replaceChildren(node('b', gold), node('small', `${date} · Seller: ${offer.seller ?? 'Unknown'}`), inspect(content, gear, item, true));
      }, false);
      const name: HTMLElement = node('span', itemName(content, item));
      name.append(node('small', `Lv ${item.level} · ${gold}${item.unidentified === true ? ' · Unidentified' : ''}`));
      pick.append(icon(gear), name);
      list.append(pick);
      if (offer.id === selected) pick.click();
    }
    if (!sales && (more || page > 1)) {
      if (page > 1) pages.append(button('← Previous', (): void => { page -= 1; void refresh(); }));
      pages.append(node('span', `Page ${page}`));
      if (more && page < 100) pages.append(button('Next →', (): void => { page += 1; void refresh(); }));
    }
  }

  async function refresh(): Promise<void> {
    request?.abort();
    const controller: AbortController = new AbortController();
    request = controller;
    const timer: number = window.setTimeout((): void => controller.abort(), 10000);
    results.replaceChildren();
    pages.replaceChildren();
    status.textContent = 'Loading trades…';
    const query: URLSearchParams = new URLSearchParams(filterQuery({ slot, rarity, sort, maxPrice, page, minLevel: null, maxLevel: null }));
    if (base !== undefined) query.set('base', base.id);
    const path: string = sales ? AUCTION_API.salesPath : `/v1/auction/public?${query.toString()}`;
    const response: Answer | null = await exchange(fetch, url + path, { method: 'GET', credentials: 'omit', cache: 'no-store', signal: controller.signal });
    window.clearTimeout(timer);
    if (request !== controller) return;
    if (response?.status === 200) {
      if (sales) {
        const sold: PublicSale[] | null = readPublicSales(content, response.body);
        if (sold !== null) {
          show(sold.filter((sale): boolean => base === undefined || base.id === sale.item.base), false);
          return;
        }
      } else {
        const live: ListingPage | null = readMarketPage(content, response.body);
        if (live !== null) {
          show(live.listings, live.more);
          return;
        }
      }
    }
    status.textContent = response?.status === 429 ? 'Too many requests. Refresh in a minute.' : 'Could not load trades. Please refresh.';
  }

  const apply = (): void => {
      const value: number = Number(price.value);
      if (price.value !== '' && (!Number.isSafeInteger(value) || value < 1 || value > 1000000)) {
        status.textContent = 'Enter a gold price from 1 to 1,000,000.';
        return;
      }
      maxPrice = price.value === '' ? null : value;
      reset();
    };
  price.addEventListener('keydown', (event: KeyboardEvent): void => { if (event.key === 'Enter') apply(); });

  function reset(): void {
    page = 1;
    tabs.replaceChildren(button('Live listings', (): void => { sales = false; reset(); }, !sales), button('Recent sales', (): void => { sales = true; reset(); }, sales), button('Refresh', (): void => { void refresh(); }));
    const slots: HTMLElement = node('div', '', 'filters');
    const grades: HTMLElement = node('div', '', 'filters');
    slots.append(button('All slots', (): void => { slot = null; reset(); }, slot === null));
    for (const id of ITEM_SLOTS) slots.append(button(slotName(id), (): void => { slot = id; reset(); }, slot === id));
    grades.append(button('All rarities', (): void => { rarity = null; reset(); }, rarity === null));
    for (const r of content.rarities) grades.append(button(r.name, (): void => { rarity = r.id; reset(); }, rarity === r.id));
    grades.append(button('Cheapest', (): void => { sort = 'price'; reset(); }, sort === 'price'), button('Newest', (): void => { sort = 'newest'; reset(); }, sort === 'newest'));
    grades.append(price, button('Apply', apply));
    filters.replaceChildren();
    if (!sales) {
      if (base === undefined) filters.append(slots);
      filters.append(grades);
    }
    void refresh();
  }
  reset();
}
