import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { LedgerItem } from '../../sim/world/ledger.ts';
import type { ListRefusal } from '../../sim/world/purse.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { key, t, tn } from '../../sim/text/translate.ts';
import type { AuctionFilters, AuctionRefusal, AuctionRules, AuctionSort, Listing, MyAuction, PriceBasis, PublicSale, Sale } from '../backend/auction-api.ts';

export type AuctionTab = 'browse' | 'sell' | 'mine' | 'history';

export const AUCTION_TABS: readonly AuctionTab[] = ['browse', 'sell', 'mine', 'history'];

export const TAB_NAMES: Readonly<Record<AuctionTab, string>> = { browse: key('Browse'), sell: key('Sell'), mine: key('Mine'), history: key('History') };

export type SalesView = { readonly kind: 'loading' } | { readonly kind: 'ready'; readonly sales: readonly PublicSale[] } | { readonly kind: 'missing' };

export const AUCTION_WATCH: { readonly everyMs: number } = {
  everyMs: 120_000,
};

export function peekDue(peekedAt: number | null, now: number, mine: MyAuction | null): boolean {
  if (peekedAt === null) return true;
  if (mine === null) return now - peekedAt >= AUCTION_WATCH.everyMs;
  return mine.listings.length > 0 && now - peekedAt >= AUCTION_WATCH.everyMs;
}

export type LineTone = 'note' | 'done' | 'refusal';

export interface AuctionLine {
  readonly text: string;
  readonly tone: LineTone;
}

export type ChoiceField = 'slot' | 'rarity' | 'sort';

export const SORTS: readonly AuctionSort[] = ['price', 'newest'];

export function choiceFilter(field: ChoiceField, value: string): Partial<AuctionFilters> {
  if (field === 'slot') return { slot: ITEM_SLOTS.find((each: string): boolean => each === value) ?? null };
  if (field === 'rarity') return { rarity: value === '' ? null : value };
  return { sort: SORTS.find((each: AuctionSort): boolean => each === value) ?? 'price' };
}

export const FIRST_PAGE: AuctionFilters = { slot: null, rarity: null, minLevel: null, maxLevel: null, maxPrice: null, sort: 'price', page: 1 };

const MS_PER_MINUTE: number = 60_000;
const MINUTES_PER_HOUR: number = 60;
const PERCENT: number = 100;

const REFUSAL_LINES: Readonly<Record<AuctionRefusal, string>> = {
  bad_request: key('The auctioneer did not follow that.'),
  bad_price: key('That price is not allowed.'),
  no_such_listing: key('That listing does not exist.'),
  listing_gone: key('That listing is gone.'),
  price_changed: key('The price changed. Look again.'),
  own_listing: key('That is your own listing.'),
  not_enough_gold: key('Not enough gold.'),
  not_listable: key('That item cannot be listed.'),
  no_character: key('The house needs a saved character.'),
  too_many_listings: key('You have as many listings open as the house allows.'),
  level_too_low: key('You are too new here to sell.'),
  rate_limited: key('Too quick. Wait a moment.'),
  unauthorized: key('Your session ended. Reload to go on.'),
};

const PICK_LINES: Readonly<Record<ListRefusal, string>> = {
  empty: key('Pick an item from your bags or stash.'),
  unverified: key('This item was never recorded, so it cannot be sold. Trader purchases and some early or offline finds are not recorded.'),
  story: key('This cannot be sold.'),
  unidentified: key('Unidentified items cannot be listed. Have it identified first.'),
};

export const RECORDING_LINE: AuctionLine = { text: key('This item is still being recorded. Try again in a moment.'), tone: 'note' };

export const AUCTION_LINES: {
  readonly closed: AuctionLine;
  readonly failed: AuctionLine;
  readonly noRoom: AuctionLine;
  readonly listed: AuctionLine;
  readonly bought: AuctionLine;
  readonly cancelled: AuctionLine;
  readonly nothing: AuctionLine;
  readonly pick: AuctionLine;
} = {
  closed: { text: key('The auction house is closed.'), tone: 'refusal' },
  failed: { text: key('The auctioneer did not answer. Nothing changed.'), tone: 'refusal' },
  noRoom: { text: key('Make room in your bags or stash first.'), tone: 'refusal' },
  listed: { text: key('Listed.'), tone: 'done' },
  bought: { text: key('Bought.'), tone: 'done' },
  cancelled: { text: key('The item is back with you.'), tone: 'done' },
  nothing: { text: key('Nothing is waiting.'), tone: 'note' },
  pick: { text: PICK_LINES.empty, tone: 'note' },
};

export type AuctionLineName = keyof typeof AUCTION_LINES;

export function shownLine(line: AuctionLine): AuctionLine {
  return { text: t(line.text), tone: line.tone };
}

export function auctionLine(name: AuctionLineName): AuctionLine {
  return shownLine(AUCTION_LINES[name]);
}

export function recordingLine(): AuctionLine {
  return shownLine(RECORDING_LINE);
}

export function refusalLine(code: AuctionRefusal, rules: AuctionRules | null): AuctionLine {
  if (code === 'level_too_low' && rules !== null && rules.sellLevel > 0) return { text: t('Selling needs level {level}.', { level: rules.sellLevel }), tone: 'refusal' };
  if (code === 'too_many_listings' && rules !== null) return { text: tn('All {count} of your listings are open. Cancel one or wait for a sale.', 'All {count} of your listings are open. Cancel one or wait for a sale.', rules.maxListings), tone: 'refusal' };
  return { text: t(REFUSAL_LINES[code]), tone: 'refusal' };
}

export function suggestionLine(basis: PriceBasis): string {
  if (basis.kind === 'default') return t('Suggested price: no similar items yet');
  return tn('Suggested from {count} similar item', 'Suggested from {count} similar items', basis.count);
}

export function listedLine(open: number, rules: AuctionRules): string {
  return t('{open} of {max} listed', { open: Math.min(open, rules.maxListings), max: rules.maxListings });
}

export const UNSELLABLE_HINT: string = key("Can't be sold here: never recorded");

export function pickLine(reason: ListRefusal): AuctionLine {
  return { text: t(PICK_LINES[reason]), tone: reason === 'empty' ? 'note' : 'refusal' };
}

export function priceLine(rules: AuctionRules | null): AuctionLine {
  return rules === null ? { text: t('Set a price in whole gold.'), tone: 'refusal' } : { text: t('Set a price from {min} to {max} gold.', { min: rules.minPrice, max: rules.maxPrice }), tone: 'refusal' };
}

export function collectedLine(gold: number, items: number): AuctionLine {
  if (gold > 0 && items > 0) return { text: tn('Collected {gold} gold and {count} item.', 'Collected {gold} gold and {count} items.', items, { gold }), tone: 'done' };
  if (gold > 0) return { text: t('Collected {gold} gold.', { gold }), tone: 'done' };
  if (items > 0) return { text: tn('Collected {count} item.', 'Collected {count} items.', items), tone: 'done' };
  return auctionLine('nothing');
}

export function parsePrice(text: string, rules: AuctionRules | null): number | null {
  const trimmed: string = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const price: number = Number(trimmed);
  if (!Number.isSafeInteger(price) || price < 1) return null;
  if (rules !== null && (price < rules.minPrice || price > rules.maxPrice)) return null;
  return price;
}

export function parseLevel(text: string): number | null {
  const trimmed: string = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const level: number = Number(trimmed);
  return Number.isSafeInteger(level) && level >= 1 ? level : null;
}

export function timeLeft(endsAt: string, now: number): string {
  const minutes: number = Math.max(0, Math.ceil((Date.parse(endsAt) - now) / MS_PER_MINUTE));
  if (minutes <= 0) return t('Ending');
  if (minutes < MINUTES_PER_HOUR) return t('{minutes}m left', { minutes });
  const hours: number = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest: number = minutes % MINUTES_PER_HOUR;
  return rest === 0 ? t('{hours}h left', { hours }) : t('{hours}h {minutes}m left', { hours, minutes: rest });
}

export function listingSub(listing: Pick<Listing, 'listedAt' | 'endsAt'>, now: number): string {
  return listing.endsAt === null ? t('Listed {ago}', { ago: agoLine(listing.listedAt, now) }) : timeLeft(listing.endsAt, now);
}

export function termsLine(rules: AuctionRules): string {
  const cut: number = Math.round(rules.cut * PERCENT);
  if (rules.lifeHours === null) return cut > 0 ? t('The house keeps {cut}% of a sale. Listings stay open until sold or cancelled.', { cut }) : t('Listings stay open until sold or cancelled.');
  return cut > 0 ? tn('The house keeps {cut}% of a sale. Listings last {count} hours.', 'The house keeps {cut}% of a sale. Listings last {count} hours.', rules.lifeHours, { cut }) : tn('Listings last {count} hours.', 'Listings last {count} hours.', rules.lifeHours);
}

export function proceeds(price: number, rules: AuctionRules | null): number {
  return rules === null ? price : price - Math.floor(price * rules.cut);
}

export function saleLine(sale: Sale): string {
  if (sale.outcome === 'cancelled') return t('Cancelled');
  if (sale.outcome === 'expired') return sale.collected ? t('Expired · back with you') : t('Expired · waiting');
  return sale.collected ? t('Sold for {price} · you got {proceeds}', { price: sale.price, proceeds: sale.proceeds }) : t('Sold for {price} · {proceeds} waiting', { price: sale.price, proceeds: sale.proceeds });
}

const SOMEONE: string = key('Someone');
const MINUTES_PER_DAY: number = 1440;

export function agoLine(at: string, now: number): string {
  const minutes: number = Math.max(0, Math.floor((now - Date.parse(at)) / MS_PER_MINUTE));
  if (minutes < 1) return t('just now');
  if (minutes < MINUTES_PER_HOUR) return t('{minutes}m ago', { minutes });
  if (minutes < MINUTES_PER_DAY) return t('{hours}h ago', { hours: Math.floor(minutes / MINUTES_PER_HOUR) });
  return t('{days}d ago', { days: Math.floor(minutes / MINUTES_PER_DAY) });
}

export function tradeLine(sale: PublicSale): string {
  const seller: string = sale.seller ?? t(SOMEONE);
  const buyer: string = sale.buyer ?? t(SOMEONE);
  if (sale.you === 'seller') return t('You sold to {buyer}', { buyer });
  if (sale.you === 'buyer') return t('You bought from {seller}', { seller });
  return t('{seller} sold to {buyer}', { seller, buyer });
}

export function waitingCue(gold: number): string {
  return gold > 0 ? t('{gold} at the auctioneer', { gold }) : '';
}

export interface ShownItems {
  shown(item: LedgerItem): ItemInstance;
}

export function createShownItems(): ShownItems {
  const uids: Map<string, number> = new Map<string, number>();
  return {
    shown(item: LedgerItem): ItemInstance {
      const known: number | undefined = uids.get(item.id);
      const uid: number = known ?? -(uids.size + 1);
      if (known === undefined) uids.set(item.id, uid);
      return { uid, base: item.base, rarity: item.rarity, level: item.level, affixes: item.affixes, ledger: item.id };
    },
  };
}
