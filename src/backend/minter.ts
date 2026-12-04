import { confirmItem, giveTickets, keepTickets, takeClaims } from '../../sim/world/ledger.ts';
import type { LedgerItem, LootTicket, MintClaim } from '../../sim/world/ledger.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import type { Clock, KeyValueStore, Timers } from './backend.ts';
import type { LedgerApi, MintAnswer, TicketAnswer, TicketHand } from './ledger-api.ts';
import { parseSyncRecord, SYNC_KEY } from './sync-record.ts';
import type { SyncRecord } from './sync-record.ts';

export interface Minter {
  pump(world: World): boolean;
  unverified(world: World, item: ItemInstance): boolean;
  forget(): void;
}

export interface MinterOptions {
  readonly serverUrl: string;
  readonly store: KeyValueStore;
  readonly api: LedgerApi;
  readonly clock: Clock;
  readonly timers: Timers;
}

interface Confirmed {
  readonly uid: number;
  readonly item: LedgerItem;
}

export const MINTER: { readonly lowTickets: number; readonly refreshShare: number; readonly refillGapMs: number; readonly limitGapMs: number; readonly requestMs: number; readonly retryMs: number; readonly attempts: number } = {
  lowTickets: 6,
  refreshShare: 0.5,
  refillGapMs: 5000,
  limitGapMs: 180_000,
  requestMs: 6000,
  retryMs: 3000,
  attempts: 3,
};

export function createMinter(options: MinterOptions): Minter {
  const { api, clock, timers } = options;
  const pending: Set<number> = new Set<number>();
  const confirmed: Confirmed[] = [];
  let hand: TicketHand | null = null;
  let handAt: number = 0;
  let handLifeMs: number = Number.POSITIVE_INFINITY;
  const seen: Map<number, number> = new Map<number, number>();

  const note = (received: readonly LootTicket[], at: number): void => {
    const ids: ReadonlySet<number> = new Set<number>(received.map((ticket: LootTicket): number => ticket.id));
    for (const [id, first] of seen) if (!ids.has(id) && at - first >= handLifeMs) seen.delete(id);
    for (const ticket of received) if (!seen.has(ticket.id)) seen.set(ticket.id, at);
  };
  let asking: boolean = false;
  let askedAt: number = Number.NEGATIVE_INFINITY;
  let gapMs: number = MINTER.refillGapMs;
  let round: number = 0;

  const token = (): string | null => {
    const record: SyncRecord | null = parseSyncRecord(options.store.read(SYNC_KEY), options.serverUrl);
    return record === null ? null : record.token;
  };

  const ask = (held: string): void => {
    asking = true;
    askedAt = clock();
    const mine: number = round;
    const receive = async (): Promise<void> => {
      const answer: TicketAnswer = await api.tickets(held, AbortSignal.timeout(MINTER.requestMs));
      if (mine !== round) return;
      asking = false;
      gapMs = answer.kind === 'limit' ? MINTER.limitGapMs : MINTER.refillGapMs;
      if (answer.kind !== 'ok') return;
      hand = answer.hand;
      handAt = clock();
      handLifeMs = answer.hand.lifeMs;
      note(answer.hand.tickets, handAt);
    };
    void receive();
  };

  const send = (held: string, claim: MintClaim, attempt: number, mine: number): void => {
    const settle = async (): Promise<void> => {
      if (mine !== round) return;
      const answer: MintAnswer = await api.mint(held, claim, AbortSignal.timeout(MINTER.requestMs));
      if (mine !== round) return;
      if (answer.kind === 'minted') {
        confirmed.push({ uid: claim.uid, item: answer.item });
        return;
      }
      if (answer.kind === 'failed' && attempt < MINTER.attempts) {
        timers.after(MINTER.retryMs * attempt, (): void => send(held, claim, attempt + 1, mine));
        return;
      }
      pending.delete(claim.uid);
    };
    void settle();
  };

  const stale = (world: World, now: number): boolean => {
    if (world.ledger.tickets.length < MINTER.lowTickets) return true;
    return now - handAt > handLifeMs * MINTER.refreshShare;
  };

  return {
    pump: (world: World): boolean => {
      let changed: boolean = false;
      for (const done of confirmed.splice(0, confirmed.length)) {
        changed = confirmItem(world, done.uid, done.item) || changed;
        pending.delete(done.uid);
      }
      if (hand !== null) {
        giveTickets(world, hand.tickets);
        hand = null;
      }
      const now: number = clock();
      keepTickets(world, (ticket: LootTicket): boolean => {
        const first: number | undefined = seen.get(ticket.id);
        return first !== undefined && now - first < handLifeMs;
      });
      const held: string | null = token();
      if (held === null) return changed;
      const claims: readonly MintClaim[] = takeClaims(world);
      for (const claim of claims) {
        pending.add(claim.uid);
        send(held, claim, 1, round);
      }
      if (!asking && now - askedAt >= gapMs && stale(world, now)) ask(held);
      return changed;
    },
    forget(): void {
      round += 1;
      pending.clear();
      confirmed.length = 0;
      hand = null;
      handAt = 0;
      handLifeMs = Number.POSITIVE_INFINITY;
      seen.clear();
      asking = false;
      askedAt = Number.NEGATIVE_INFINITY;
      gapMs = MINTER.refillGapMs;
    },
    unverified: (world: World, item: ItemInstance): boolean => item.ledger === null && !pending.has(item.uid) && (token() === null || !world.ledger.waiting.some((late): boolean => late.uid === item.uid)),
  };
}
