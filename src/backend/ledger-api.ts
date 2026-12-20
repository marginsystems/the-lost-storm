import type { TimedExchange } from './request-times.ts';
import type { Fields } from '../../sim/content/read.ts';
import { isFields } from '../../sim/content/read.ts';
import type { Content } from '../../sim/content/types.ts';
import type { ItemSource, LedgerItem, LootTicket, MintClaim } from '../../sim/world/ledger.ts';
import { headers, plainRequest, retryAfterMs } from './api.ts';
import type { Answer, FetchFn } from './api.ts';
import { LEDGER_READ, readLedgerItem } from './ledger-read.ts';

export { readLedgerItem };

export interface TicketHand {
  readonly tickets: readonly LootTicket[];
  readonly lifeMs: number;
}

export type TicketAnswer = { readonly kind: 'ok'; readonly hand: TicketHand } | { readonly kind: 'limit' } | { readonly kind: 'auth' } | { readonly kind: 'refused' } | { readonly kind: 'failed' };

export interface ResumeClaim {
  readonly uid: number;
  readonly ticket: number;
  readonly resume: true;
}

export type MintAnswer = { readonly kind: 'wait'; readonly afterMs: number; readonly durable?: true } | { readonly kind: 'minted'; readonly item: LedgerItem } | { readonly kind: 'auth' } | { readonly kind: 'refused' } | { readonly kind: 'failed' };

export interface LedgerApi {
  tickets(token: string, signal: AbortSignal): Promise<TicketAnswer>;
  mint(token: string, claim: MintClaim | ResumeClaim, signal: AbortSignal): Promise<MintAnswer>;
}

export const LEDGER_API: { readonly ticketsPath: string; readonly mintPath: string; readonly maxTickets: number; readonly maxAffixes: number; readonly maxSeed: number; readonly busyCode: string; readonly ticketLimitCode: string } = {
  ticketsPath: '/v1/items/tickets',
  mintPath: '/v1/items/mint',
  maxTickets: 64,
  maxAffixes: LEDGER_READ.maxAffixes,
  maxSeed: 4_294_967_295,
  busyCode: 'rate_limited',
  ticketLimitCode: 'ticket_limit',
};

function whole(source: Fields, key: string, min: number, max: number): number | null {
  const value: unknown = source[key];
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}

function readTicket(value: unknown): LootTicket | null {
  if (!isFields(value)) return null;
  const id: number | null = whole(value, 'id', 1, Number.MAX_SAFE_INTEGER);
  const seed: number | null = whole(value, 'seed', 0, LEDGER_API.maxSeed);
  return id === null || seed === null ? null : { id, seed };
}

export function readTicketHand(value: unknown): TicketHand | null {
  if (!isFields(value) || !Array.isArray(value['tickets'])) return null;
  const list: readonly unknown[] = value['tickets'];
  const lifeMs: number | null = whole(value, 'lifeMs', 1, Number.MAX_SAFE_INTEGER);
  if (lifeMs === null || list.length > LEDGER_API.maxTickets) return null;
  const tickets: (LootTicket | null)[] = list.map(readTicket);
  if (!tickets.every((ticket: LootTicket | null): boolean => ticket !== null)) return null;
  return { tickets: tickets.filter((ticket: LootTicket | null): ticket is LootTicket => ticket !== null), lifeMs };
}

function sourceBody(source: ItemSource): unknown {
  return source.kind === 'first' ? { kind: 'first', base: source.base, from: { ...source.from } } : { ...source };
}

function errorCode(body: unknown): string | null {
  const error: unknown = isFields(body) ? body['error'] : null;
  const code: unknown = isFields(error) ? error['code'] : null;
  return typeof code === 'string' ? code : null;
}

function settledKind(answer: Answer | null): 'auth' | 'refused' | 'failed' {
  if (answer === null || answer.status === 408 || answer.status >= 500) return 'failed';
  if (answer.status === 401) return 'auth';
  if (answer.status === 429 && errorCode(answer.body) === LEDGER_API.busyCode) return 'failed';
  return 'refused';
}

export function createLedgerApi(baseUrl: string, fetchFn: FetchFn, content: Content, request: TimedExchange = plainRequest): LedgerApi {
  return {
    tickets: async (token: string, signal: AbortSignal): Promise<TicketAnswer> => {
      const answer: Answer | null = await request('tickets', fetchFn, `${baseUrl}${LEDGER_API.ticketsPath}`, { method: 'POST', headers: headers(token), signal });
      if (answer !== null && answer.status === 429 && errorCode(answer.body) === LEDGER_API.ticketLimitCode) return { kind: 'limit' };
      if (answer === null || answer.status !== 200) return { kind: settledKind(answer) };
      const hand: TicketHand | null = readTicketHand(answer.body);
      return hand === null ? { kind: 'failed' } : { kind: 'ok', hand };
    },
    mint: async (token: string, claim: MintClaim | ResumeClaim, signal: AbortSignal): Promise<MintAnswer> => {
      const body: string = JSON.stringify('resume' in claim ? { ticket: claim.ticket, resume: true } : { ticket: claim.ticket, source: sourceBody(claim.source), level: claim.level, boost: claim.boost, ...(claim.legendary !== undefined && claim.legendary !== 1 ? { legendary: claim.legendary } : {}) });
      const answer: Answer | null = await request('mint', fetchFn, `${baseUrl}${LEDGER_API.mintPath}`, { method: 'POST', headers: headers(token), body, signal });
      if (answer?.status === 429 && errorCode(answer.body) === LEDGER_API.busyCode && isFields(answer.body)) {
        const afterMs: number | null = whole(answer.body, 'retryAfterMs', 1, Number.MAX_SAFE_INTEGER) ?? retryAfterMs(answer.retryAfter);
        if (afterMs !== null) return { kind: 'wait', afterMs, ...(answer.body['durable'] === true ? { durable: true } : {}) };
      }
      if (answer === null || (answer.status !== 200 && answer.status !== 201)) return { kind: settledKind(answer) };
      const item: LedgerItem | null = isFields(answer.body) ? readLedgerItem(content, answer.body['item']) : null;
      return item === null ? { kind: 'failed' } : { kind: 'minted', item };
    },
  };
}
