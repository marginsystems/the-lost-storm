import type { ItemSpot, Listable, ListRefusal } from '../../sim/world/purse.ts';
import { findLedger, freeSlots, hasRoom, itemAt, listable } from '../../sim/world/purse.ts';
import type { PurseEntry } from '../../sim/world/ledger.ts';
import type { Command, ItemInstance, World } from '../../sim/world/types.ts';
import type { AuctionAnswer, AuctionFilters, AuctionRules, Listed, Listing, ListingPage, MyAuction, PriceBasis, PriceSuggestion, PublicSale, Sale } from '../backend/auction-api.ts';
import type { AuctionHouse } from '../backend/auction.ts';
import type { AuctionLine, AuctionTab, SalesView } from './auction-model.ts';
import { auctionLine, collectedLine, FIRST_PAGE, parsePrice, peekDue, pickLine, priceLine, recordingLine, refusalLine } from './auction-model.ts';

export type AuctionWork = 'list' | 'buy' | 'cancel' | 'collect';

export interface AuctionState {
  readonly tab: AuctionTab;
  readonly filters: AuctionFilters;
  readonly page: ListingPage | null;
  readonly mine: MyAuction | null;
  readonly history: readonly Sale[] | null;
  readonly sales: SalesView;
  readonly picked: string | null;
  readonly price: string;
  readonly suggested: PriceBasis | null;
  readonly confirm: string | null;
  readonly work: AuctionWork | null;
  readonly loading: boolean;
  readonly line: AuctionLine | null;
  readonly closed: boolean;
}

interface FlowState {
  tab: AuctionTab;
  filters: AuctionFilters;
  page: ListingPage | null;
  mine: MyAuction | null;
  history: readonly Sale[] | null;
  sales: SalesView;
  picked: string | null;
  price: string;
  suggested: PriceBasis | null;
  confirm: string | null;
  work: AuctionWork | null;
  loading: boolean;
  line: AuctionLine | null;
  closed: boolean;
}

export interface AuctionFlowOptions {
  readonly house: AuctionHouse;
  readonly world: () => World;
  readonly send: (command: Command) => void;
  readonly sync: () => Promise<void>;
  readonly unverified: (item: ItemInstance) => boolean;
}

export interface AuctionFlow {
  state(): AuctionState;
  revision(): number;
  rules(): AuctionRules | null;
  open(): void;
  refresh(): void;
  setTab(tab: AuctionTab): void;
  filter(next: Partial<AuctionFilters>): void;
  turn(delta: number): void;
  pick(spot: ItemSpot): void;
  setPrice(text: string): void;
  close(): void;
  openCount(): number;
  full(): boolean;
  list(): Promise<void>;
  ask(listing: string): void;
  buy(listing: string): Promise<void>;
  cancel(listing: string): Promise<void>;
  collect(): Promise<void>;
  watch(now: number, open: boolean): void;
  waitingGold(): number;
}

type Unanswered = Exclude<AuctionAnswer<never>, { readonly kind: 'ok' }>;

export function createAuctionFlow(options: AuctionFlowOptions): AuctionFlow {
  const { house } = options;
  const refusedLine = (reason: ListRefusal, spot: ItemSpot): AuctionLine => {
    const item: ItemInstance | null = itemAt(options.world(), spot);
    return reason === 'unverified' && item !== null && !options.unverified(item) ? recordingLine() : pickLine(reason);
  };
  const state: FlowState = { tab: 'browse', filters: FIRST_PAGE, page: null, mine: null, history: null, sales: { kind: 'loading' }, picked: null, price: '', suggested: null, confirm: null, work: null, loading: false, line: null, closed: false };
  let changes: number = 0;
  let browseTurn: number = 0;
  let mineTurn: number = 0;
  let historyTurn: number = 0;
  let salesTurn: number = 0;
  let peekedAt: number | null = null;
  let peeking: boolean = false;
  let suggestTurn: number = 0;
  let typed: boolean = false;

  const touch = (): void => {
    changes += 1;
  };
  const say = (line: AuctionLine | null): void => {
    state.line = line;
    touch();
  };
  const rules = (): AuctionRules | null => state.mine?.rules ?? null;
  const takesUnidentified = (): boolean => rules()?.unidentified === true;
  const purse = (): number => options.world().purse;
  const apply = (entries: readonly PurseEntry[]): void => {
    if (entries.length > 0) options.send({ type: 'purse', entries, stripped: [], unverified: [] });
  };
  const unanswered = (answer: Unanswered): void => {
    switch (answer.kind) {
      case 'closed':
        state.closed = true;
        say(auctionLine('closed'));
        return;
      case 'failed':
        say(auctionLine('failed'));
        return;
      case 'refused':
        say(refusalLine(answer.code, rules()));
        return;
    }
  };

  const browse = async (): Promise<void> => {
    browseTurn += 1;
    const mine: number = browseTurn;
    state.loading = true;
    touch();
    const answer: AuctionAnswer<ListingPage> = await house.browse(state.filters);
    if (mine !== browseTurn) return;
    state.loading = false;
    if (answer.kind === 'ok') {
      state.page = answer.value;
      touch();
    } else unanswered(answer);
  };

  const refreshHistory = async (): Promise<void> => {
    historyTurn += 1;
    const turn: number = historyTurn;
    const answer: AuctionAnswer<readonly Sale[]> = await house.history();
    if (turn !== historyTurn) return;
    if (answer.kind === 'ok') state.history = answer.value;
    else if (answer.kind === 'closed') state.history = null;
    touch();
  };

  const refreshSales = async (): Promise<void> => {
    salesTurn += 1;
    const turn: number = salesTurn;
    const answer: AuctionAnswer<readonly PublicSale[]> = await house.sales();
    if (turn !== salesTurn) return;
    switch (answer.kind) {
      case 'ok':
        state.sales = { kind: 'ready', sales: answer.value };
        break;
      case 'closed':
        state.sales = { kind: 'missing' };
        break;
      case 'refused':
      case 'failed':
        if (state.sales.kind === 'loading') state.sales = { kind: 'missing' };
        break;
    }
    touch();
  };

  const peek = async (): Promise<void> => {
    peeking = true;
    const answer: AuctionAnswer<MyAuction> = await house.mine(purse());
    peeking = false;
    if (answer.kind !== 'ok') return;
    state.mine = answer.value;
    apply(answer.value.entries);
    touch();
  };

  const refreshMine = async (): Promise<void> => {
    mineTurn += 1;
    const turn: number = mineTurn;
    const answer: AuctionAnswer<MyAuction> = await house.mine(purse());
    if (turn !== mineTurn) return;
    if (answer.kind !== 'ok') {
      unanswered(answer);
      return;
    }
    state.mine = answer.value;
    apply(answer.value.entries);
    touch();
    void refreshHistory();
  };

  const working = async <T>(work: AuctionWork, call: () => Promise<AuctionAnswer<T>>, done: (value: T) => void): Promise<void> => {
    if (state.work !== null || state.closed) return;
    state.work = work;
    state.confirm = null;
    touch();
    const answer: AuctionAnswer<T> = await call();
    state.work = null;
    if (answer.kind === 'ok') done(answer.value);
    else unanswered(answer);
    touch();
  };

  const suggest = async (ledger: string): Promise<void> => {
    suggestTurn += 1;
    const turn: number = suggestTurn;
    const answer: AuctionAnswer<PriceSuggestion> = await house.price(ledger);
    if (turn !== suggestTurn || typed || state.picked !== ledger || answer.kind !== 'ok') return;
    state.price = String(answer.value.price);
    state.suggested = answer.value.basis;
    touch();
  };

  const forgetSuggestion = (): void => {
    suggestTurn += 1;
    if (!typed) state.price = '';
    state.suggested = null;
  };

  const openCount = (): number => state.mine?.listings.length ?? 0;
  const full = (): boolean => {
    const current: AuctionRules | null = rules();
    return current !== null && openCount() >= current.maxListings;
  };

  const listingOf = (id: string): Listing | null => state.page?.listings.find((listing: Listing): boolean => listing.id === id) ?? state.mine?.listings.find((listing: Listing): boolean => listing.id === id) ?? null;

  return {
    state: (): AuctionState => state,
    revision: (): number => changes,
    rules,
    open(): void {
      state.closed = false;
      state.confirm = null;
      state.work = null;
      say(null);
      void refreshMine();
      void browse();
      if (state.tab === 'history') void refreshSales();
    },
    refresh(): void {
      if (state.closed) return;
      void refreshMine();
      if (state.tab === 'history') void refreshSales();
    },
    setTab(tab: AuctionTab): void {
      if (state.tab === tab) return;
      state.tab = tab;
      state.confirm = null;
      say(tab === 'sell' && state.picked === null ? auctionLine('pick') : null);
      if (tab === 'mine') void refreshMine();
      if (tab === 'history') void refreshSales();
    },
    filter(next: Partial<AuctionFilters>): void {
      state.filters = { ...state.filters, ...next, page: 1 };
      state.confirm = null;
      touch();
      void browse();
    },
    turn(delta: number): void {
      const page: number = state.filters.page + delta;
      if (page < 1 || (delta > 0 && state.page?.more !== true)) return;
      state.filters = { ...state.filters, page };
      state.confirm = null;
      touch();
      void browse();
    },
    pick(spot: ItemSpot): void {
      const found: Listable = listable(options.world(), spot, takesUnidentified());
      state.tab = 'sell';
      state.confirm = null;
      if (found.kind === 'refused') {
        say(refusedLine(found.reason, spot));
        return;
      }
      if (state.picked !== found.ledger) {
        forgetSuggestion();
        state.picked = found.ledger;
        void suggest(found.ledger);
      }
      say(null);
    },
    setPrice(text: string): void {
      state.price = text;
      state.suggested = null;
      typed = text.trim() !== '';
      touch();
    },
    close(): void {
      forgetSuggestion();
      typed = false;
      state.price = '';
      state.picked = null;
      touch();
    },
    openCount,
    full,
    async list(): Promise<void> {
      const world: World = options.world();
      const spot: ItemSpot | null = state.picked === null ? null : findLedger(world, state.picked);
      if (spot === null) {
        state.picked = null;
        say(auctionLine('pick'));
        return;
      }
      const found: Listable = listable(world, spot, takesUnidentified());
      if (found.kind === 'refused') {
        say(refusedLine(found.reason, spot));
        return;
      }
      if (world.player.level < (rules()?.sellLevel ?? 0)) {
        say(refusalLine('level_too_low', rules()));
        return;
      }
      if (full()) {
        say(refusalLine('too_many_listings', rules()));
        return;
      }
      const price: number | null = parsePrice(state.price, rules());
      if (price === null) {
        say(priceLine(rules()));
        return;
      }
      await working(
        'list',
        (): Promise<AuctionAnswer<Listed>> => house.list({ ledger: found.ledger, price, unidentified: found.unidentified }, purse()),
        (listed: Listed): void => {
          apply(listed.entries);
          state.picked = null;
          state.price = '';
          state.suggested = null;
          typed = false;
          state.line = auctionLine('listed');
          void refreshMine();
          void browse();
        },
      );
    },
    ask(listing: string): void {
      if (state.work !== null) return;
      const price: number = listingOf(listing)?.price ?? 0;
      if (price > options.world().player.gold) {
        state.confirm = null;
        say(refusalLine('not_enough_gold', rules()));
        return;
      }
      state.confirm = listing;
      if (state.line?.tone === 'refusal') state.line = null;
      touch();
    },
    async buy(id: string): Promise<void> {
      const listing: Listing | null = listingOf(id);
      if (listing === null || state.confirm !== id) return;
      if (!hasRoom(options.world())) {
        state.confirm = null;
        say(auctionLine('noRoom'));
        return;
      }
      await working(
        'buy',
        async (): Promise<AuctionAnswer<readonly PurseEntry[]>> => {
          await options.sync();
          return house.buy(id, listing.price, purse());
        },
        (entries: readonly PurseEntry[]): void => {
          apply(entries);
          state.line = auctionLine('bought');
          void refreshMine();
          void refreshSales();
        },
      );
      void browse();
    },
    async cancel(id: string): Promise<void> {
      if (!hasRoom(options.world())) {
        say(auctionLine('noRoom'));
        return;
      }
      await working(
        'cancel',
        (): Promise<AuctionAnswer<readonly PurseEntry[]>> => house.cancel(id, purse()),
        (entries: readonly PurseEntry[]): void => {
          apply(entries);
          state.line = auctionLine('cancelled');
          void browse();
        },
      );
      void refreshMine();
    },
    async collect(): Promise<void> {
      const waiting = state.mine?.waiting ?? null;
      if (waiting === null || (waiting.gold === 0 && waiting.items.length === 0)) {
        say(auctionLine('nothing'));
        return;
      }
      if (waiting.items.length > freeSlots(options.world())) {
        say(auctionLine('noRoom'));
        return;
      }
      await working(
        'collect',
        (): Promise<AuctionAnswer<readonly PurseEntry[]>> => house.collect(purse()),
        (entries: readonly PurseEntry[]): void => {
          apply(entries);
          state.line = collectedLine(waiting.gold, waiting.items.length);
        },
      );
      void refreshMine();
    },
    watch(now: number, open: boolean): void {
      if (open || peeking) {
        if (open) peekedAt = now;
        return;
      }
      if (!peekDue(peekedAt, now, state.mine)) return;
      peekedAt = now;
      void peek();
    },
    waitingGold: (): number => state.mine?.waiting.gold ?? 0,
  };
}
