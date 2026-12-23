import { confirmItem, giveTickets, keepTickets, reserveItem, takeClaims } from '../../sim/world/ledger.ts';
import type { LedgerItem, LootTicket, MintClaim } from '../../sim/world/ledger.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import type { Clock, KeyValueStore, Timers } from './backend.ts';
import type { LedgerApi, MintAnswer, ResumeClaim, TicketAnswer, TicketHand } from './ledger-api.ts';
import { parseSyncRecord, SYNC_KEY } from './sync-record.ts';
import type { SyncRecord } from './sync-record.ts';

export interface Minter {
  prime(onReady?: () => void): void;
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

type Claim = MintClaim | ResumeClaim;

interface Reservation {
  readonly claim: ResumeClaim;
  readonly clear: boolean;
}

interface Recovery {
  readonly claim: Claim;
  readonly held: string;
  readonly attempt: number;
  readonly due: number;
  readonly expires: number;
}

export const RECOVERY = { delaysMs: [15_000, 30_000, 60_000], spacingMs: 500, capacity: 32, waitingCapacity: 3000 } as const;

interface Confirmed {
  readonly reserved?: number;
  readonly uid: number;
  readonly item: LedgerItem;
}

export const MINTER: { readonly lowTickets: number; readonly refreshShare: number; readonly refillGapMs: number; readonly limitGapMs: number; readonly requestMs: number; readonly retryMs: number; readonly attempts: number; readonly graceMs: number } = {
  lowTickets: 16,
  refreshShare: 0.5,
  refillGapMs: 5000,
  limitGapMs: 180_000,
  requestMs: 6000,
  retryMs: 3000,
  attempts: 3,
  graceMs: 15_000,
};

function trackUnverified(world: World, seenAt: Map<number, number> | null, now: number, resume: (item: ItemInstance) => void): void {
  const noteItem = (item: ItemInstance | null): void => {
    if (item === null) return;
    if (item.ledger !== null) seenAt?.delete(item.uid);
    else {
      if (seenAt !== null && !seenAt.has(item.uid)) seenAt.set(item.uid, now);
      if (item.pendingTicket !== undefined) resume(item);
    }
  };
  for (const member of world.player.company) for (const item of Object.values(member.gear)) noteItem(item);
  for (const item of world.player.inventory) noteItem(item);
  for (const item of Object.values(world.player.equipped)) noteItem(item);
  for (const item of world.stash) noteItem(item);
  for (const item of world.satchel) noteItem(item);
  for (const ground of world.ground) if (ground.content.kind === 'item') noteItem(ground.content.item);
  for (const vendor of Object.values(world.vendors)) {
    for (const item of vendor.buyback) if (item.pendingTicket !== undefined) noteItem(item);
    for (const item of vendor.stock) if (item?.pendingTicket !== undefined) noteItem(item);
  }
  if (seenAt === null) return;
  for (const late of world.ledger.waiting) if (!seenAt.has(late.uid)) seenAt.set(late.uid, now);
}

function savedItem(world: World, uid: number): boolean {
  if (world.portal?.zone === world.zone.id) return true;
  return !world.ground.some((drop: GroundItem): boolean => !drop.kept && drop.content.kind === 'item' && drop.content.item.uid === uid);
}

export function createMinter(options: MinterOptions): Minter {
  const { api, clock, timers } = options;
  const recovery: Recovery[] = [];
  const pending: Map<number, Recovery> = new Map<number, Recovery>();
  let nextRecovery: number = 0;
  const refused: Set<number> = new Set<number>();
  const waitingAuth: Claim[] = [];
  const firstSeen: Map<number, number> = new Map<number, number>();
  const confirmed: Confirmed[] = [];
  const reservations: Reservation[] = [];
  const restored: Set<number> = new Set<number>();
  let reached: boolean = false;
  let offline: boolean = false;
  let rejectedToken: string | null = null;
  let hand: TicketHand | null = null;
  let handToken: string | null = null;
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

  const ask = (held: string, onReady?: () => void): void => {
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
      handToken = held;
      handAt = askedAt;
      handLifeMs = answer.hand.lifeMs;
      note(answer.hand.tickets, handAt);
      if (onReady !== undefined && held === token() && clock() - handAt < handLifeMs) onReady();
    };
    void receive();
  };

  const deadline = (claim: Claim): number => {
    if ('resume' in claim) return Number.POSITIVE_INFINITY;
    const first: number | undefined = seen.get(claim.ticket);
    return first === undefined ? 0 : first + handLifeMs;
  };

  const send = (held: string, claim: Claim, attempt: number, mine: number): void => {
    const settle = async (): Promise<void> => {
      if (mine !== round) return;
      const answer: MintAnswer = await api.mint(held, claim, AbortSignal.timeout(MINTER.requestMs));
      if (mine !== round) return;
      if (answer.kind !== 'minted') pending.delete(claim.uid);
      if (answer.kind === 'failed') {
        offline = true;
      } else if (answer.kind === 'auth') {
        rejectedToken = held;
        firstSeen.delete(claim.uid);
        waitingAuth.push(claim);
        return;
      } else {
        reached = true;
        offline = false;
        if (rejectedToken === held) rejectedToken = null;
      }
      if (answer.kind === 'minted') {
        confirmed.push({ uid: claim.uid, item: answer.item, ...('resume' in claim ? { reserved: claim.ticket } : {}) });
        return;
      }
      if (answer.kind === 'refused') {
        if ('resume' in claim) reservations.push({ claim, clear: true });
        refused.add(claim.uid);
        return;
      }
      if (answer.kind === 'wait' || 'resume' in claim) {
        let retry: Claim = claim;
        if (answer.kind === 'wait' && answer.durable && !('resume' in claim)) {
          const saved: ResumeClaim = { uid: claim.uid, ticket: claim.ticket, resume: true };
          reservations.push({ claim: saved, clear: false });
          retry = saved;
        }
        const expires: number = deadline(retry);
        const delayMs: number = answer.kind === 'wait' ? answer.afterMs : RECOVERY.delaysMs[2];
        const due: number = clock() + Math.max(RECOVERY.spacingMs, delayMs);
        if (due < expires && recovery.length < RECOVERY.waitingCapacity) {
          const entry: Recovery = { claim: retry, held, attempt: 1, due, expires };
          pending.set(claim.uid, entry);
          recovery.push(entry);
          if ('resume' in retry) restored.add(retry.ticket);
        } else if ('resume' in retry) {
          restored.delete(retry.ticket);
        }
        return;
      }
      if (attempt < MINTER.attempts) {
        timers.after(MINTER.retryMs * attempt, (): void => send(held, claim, attempt + 1, mine));
        return;
      }
      const delay: number | undefined = RECOVERY.delaysMs[attempt - MINTER.attempts];
      const expires: number = deadline(claim);
      const due: number = clock() + (delay ?? 0);
      if (delay !== undefined && due < expires && recovery.filter((entry: Recovery): boolean => entry.attempt > 1).length < RECOVERY.capacity) {
        recovery.push({ claim, held, attempt: attempt + 1, due, expires });
      }
    };
    void settle();
  };

  const stale = (world: World, now: number): boolean => {
    if (offline || world.ledger.tickets.length < MINTER.lowTickets) return true;
    return now - handAt > handLifeMs * MINTER.refreshShare;
  };

  return {
    prime(onReady?: () => void): void {
      const held: string | null = token();
      if (held !== null && !asking && askedAt === Number.NEGATIVE_INFINITY) ask(held, onReady);
    },
    pump: (world: World): boolean => {
      let saveChanged: boolean = false;
      for (const { claim, clear } of reservations.splice(0)) {
        if (reserveItem(world, claim.uid, claim.ticket, clear)) saveChanged ||= savedItem(world, claim.uid);
      }
      for (const done of confirmed.splice(0, confirmed.length)) {
        pending.delete(done.uid);
        const ok: boolean = confirmItem(world, done.uid, done.item, done.reserved);
        if (ok) {
          saveChanged ||= savedItem(world, done.uid);
          refused.delete(done.uid);
          firstSeen.delete(done.uid);
        } else {
          if (done.reserved !== undefined && reserveItem(world, done.uid, done.reserved, true)) saveChanged ||= savedItem(world, done.uid);
          refused.add(done.uid);
        }
      }
      if (hand !== null) {
        if (handToken === token() && clock() - handAt < handLifeMs) giveTickets(world, hand.tickets);
        handToken = null;
        hand = null;
      }
      const now: number = clock();
      keepTickets(world, (ticket: LootTicket): boolean => {
        const first: number | undefined = seen.get(ticket.id);
        return first !== undefined && now - first < handLifeMs;
      });
      const held: string | null = token();
      if (held === null) return saveChanged;
      if (held !== rejectedToken) {
        rejectedToken = null;
        if (waitingAuth.length > 0) {
          for (const claim of waitingAuth.splice(0, waitingAuth.length)) {
            firstSeen.set(claim.uid, now);
            send(held, claim, 1, round);
          }
        }
        trackUnverified(world, reached ? firstSeen : null, now, (item: ItemInstance): void => {
          const ticket: number | undefined = item.pendingTicket;
          if (ticket === undefined || restored.has(ticket) || recovery.length >= RECOVERY.waitingCapacity) return;
          const claim: ResumeClaim = { uid: item.uid, ticket, resume: true };
          const entry: Recovery = { claim, held, attempt: 1, due: now, expires: deadline(claim) };
          restored.add(ticket);
          pending.set(item.uid, entry);
          recovery.push(entry);
        });
      }
      if (recovery.length > 0 && now >= nextRecovery && held !== rejectedToken) {
        const index: number = recovery.findIndex((entry: Recovery): boolean => entry.due <= now);
        const entry: Recovery | undefined = index < 0 ? undefined : recovery.splice(index, 1)[0];
        if (entry !== undefined && now < entry.expires && held === entry.held) {
          nextRecovery = now + RECOVERY.spacingMs;
          send(held, entry.claim, entry.attempt, round);
        } else if (entry !== undefined) {
          pending.delete(entry.claim.uid);
          if ('resume' in entry.claim) restored.delete(entry.claim.ticket);
        }
      }
      const claims: readonly MintClaim[] = takeClaims(world);
      for (const claim of claims) {
        if (held === rejectedToken) {
          waitingAuth.push(claim);
          continue;
        }
        if (reached && !firstSeen.has(claim.uid)) firstSeen.set(claim.uid, now);
        send(held, claim, 1, round);
      }
      if (!asking && held !== rejectedToken && now - askedAt >= gapMs && stale(world, now)) ask(held);
      return saveChanged;
    },
    forget(): void {
      round += 1;
      recovery.length = 0;
      pending.clear();
      reservations.length = 0;
      restored.clear();
      nextRecovery = 0;
      refused.clear();
      waitingAuth.length = 0;
      firstSeen.clear();
      confirmed.length = 0;
      reached = false;
      offline = false;
      rejectedToken = null;
      hand = null;
      handAt = 0;
      handToken = null;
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
      const waiting: Recovery | undefined = pending.get(item.uid);
      if (waiting !== undefined && waiting.held === held && now < waiting.expires) return false;
      const recorded: number | undefined = firstSeen.get(item.uid);
      if (recorded === undefined) {
        firstSeen.set(item.uid, now);
        return false;
      }
      return now - recorded >= MINTER.graceMs;
    },
  };
}
