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

export const MINTER: { readonly lowTickets: number; readonly refreshShare: number; readonly refillGapMs: number; readonly limitGapMs: number; readonly requestMs: number; readonly retryMs: number; readonly attempts: number; readonly graceMs: number } = {
  lowTickets: 6,
  refreshShare: 0.5,
  refillGapMs: 5000,
  limitGapMs: 180_000,
  requestMs: 6000,
  retryMs: 3000,
  attempts: 3,
  graceMs: 15_000,
};

function trackUnverified(world: World, seenAt: Map<number, number>, now: number): void {
  const noteItem = (item: ItemInstance | null): void => {
    if (item === null) return;
    if (item.ledger !== null) seenAt.delete(item.uid);
    else if (!seenAt.has(item.uid)) seenAt.set(item.uid, now);
  };
  for (const member of world.player.company) for (const item of Object.values(member.gear)) noteItem(item);
  for (const item of world.player.inventory) noteItem(item);
  for (const item of Object.values(world.player.equipped)) noteItem(item);
  for (const item of world.stash) noteItem(item);
  for (const item of world.satchel) noteItem(item);
  for (const ground of world.ground) if (ground.content.kind === 'item') noteItem(ground.content.item);
  for (const late of world.ledger.waiting) if (!seenAt.has(late.uid)) seenAt.set(late.uid, now);
}

export function createMinter(options: MinterOptions): Minter {
  const { api, clock, timers } = options;
  const pending: Set<number> = new Set<number>();
  const refused: Set<number> = new Set<number>();
  const waitingAuth: MintClaim[] = [];
  const firstSeen: Map<number, number> = new Map<number, number>();
  const confirmed: Confirmed[] = [];
  let reached: boolean = false;
  let offline: boolean = false;
  let rejectedToken: string | null = null;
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
      if (answer.kind === 'failed') {
        offline = true;
      } else if (answer.kind === 'auth') {
        rejectedToken = held;
      } else {
        reached = true;
        offline = false;
        if (rejectedToken === held) rejectedToken = null;
      }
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
      if (answer.kind === 'failed') {
        offline = true;
      } else if (answer.kind === 'auth') {
        rejectedToken = held;
        pending.delete(claim.uid);
        firstSeen.delete(claim.uid);
        waitingAuth.push(claim);
        return;
      } else {
        reached = true;
        offline = false;
        if (rejectedToken === held) rejectedToken = null;
      }
      if (answer.kind === 'minted') {
        confirmed.push({ uid: claim.uid, item: answer.item });
        return;
      }
      if (answer.kind === 'refused') {
        pending.delete(claim.uid);
        refused.add(claim.uid);
        return;
      }
      if (attempt < MINTER.attempts) {
        timers.after(MINTER.retryMs * attempt, (): void => send(held, claim, attempt + 1, mine));
        return;
      }
      pending.delete(claim.uid);
    };
    void settle();
  };

  const stale = (world: World, now: number): boolean => {
    if (offline || world.ledger.tickets.length < MINTER.lowTickets) return true;
    return now - handAt > handLifeMs * MINTER.refreshShare;
  };

  return {
    pump: (world: World): boolean => {
      let changed: boolean = false;
      for (const done of confirmed.splice(0, confirmed.length)) {
        const ok: boolean = confirmItem(world, done.uid, done.item);
        changed = ok || changed;
        pending.delete(done.uid);
        if (ok) {
          refused.delete(done.uid);
          firstSeen.delete(done.uid);
        } else {
          refused.add(done.uid);
        }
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
      if (held !== rejectedToken) {
        rejectedToken = null;
        if (waitingAuth.length > 0) {
          for (const claim of waitingAuth.splice(0, waitingAuth.length)) {
            pending.add(claim.uid);
            firstSeen.set(claim.uid, now);
            send(held, claim, 1, round);
          }
        }
      }
      const claims: readonly MintClaim[] = takeClaims(world);
      for (const claim of claims) {
        if (held === rejectedToken) {
          waitingAuth.push(claim);
          continue;
        }
        pending.add(claim.uid);
        if (reached && !firstSeen.has(claim.uid)) firstSeen.set(claim.uid, now);
        send(held, claim, 1, round);
      }
      if (reached && held !== rejectedToken) trackUnverified(world, firstSeen, now);
      if (!asking && held !== rejectedToken && now - askedAt >= gapMs && stale(world, now)) ask(held);
      return changed;
    },
    forget(): void {
      round += 1;
      pending.clear();
      refused.clear();
      waitingAuth.length = 0;
      firstSeen.clear();
      confirmed.length = 0;
      reached = false;
      offline = false;
      rejectedToken = null;
      hand = null;
      handAt = 0;
      handLifeMs = Number.POSITIVE_INFINITY;
      seen.clear();
      asking = false;
      askedAt = Number.NEGATIVE_INFINITY;
      gapMs = MINTER.refillGapMs;
    },
    unverified: (_world: World, item: ItemInstance): boolean => {
      if (item.ledger !== null) return false;
      const held: string | null = token();
      if (held === null || held === rejectedToken || !reached || offline) return false;
      if (refused.has(item.uid)) return true;
      const now: number = clock();
      const recorded: number | undefined = firstSeen.get(item.uid);
      if (recorded === undefined) {
        firstSeen.set(item.uid, now);
        return false;
      }
      return now - recorded >= MINTER.graceMs;
    },
  };
}
