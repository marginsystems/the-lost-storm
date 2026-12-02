import type { PartyState } from './party-model.ts';
import { inParty, leads } from './party-model.ts';
import type { PartyListing } from './party-protocol.ts';
import { PARTY_LIMITS } from './party-protocol.ts';

export const FINDER = {
  refreshMs: 8000,
  title: 'Parties',
  list: 'List my party',
  listed: 'Listed',
  unlisted: 'Not listed',
  stop: 'Stop',
  join: 'Join',
  empty: 'No open parties. List yours so others can join.',
} as const;

export type SelfRow = 'none' | 'list' | 'stop';

export function selfRow(state: PartyState): SelfRow {
  if (inParty(state) && !leads(state)) return 'none';
  if (state.open) return 'stop';
  return state.members.length < PARTY_LIMITS.size ? 'list' : 'none';
}

export function dueFind(expanded: boolean, askedAt: number | null, now: number): boolean {
  return expanded && (askedAt === null || now - askedAt >= FINDER.refreshMs);
}

export function summaryText(listings: readonly PartyListing[]): string {
  return listings.length === 0 ? '' : `${String(listings.length)} open`;
}

export function placeText(listing: PartyListing, zoneName: (zone: string) => string | null): string {
  const level: string = listing.level === null ? '' : `Level ${String(listing.level)}`;
  const zone: string = listing.zone === null ? '' : (zoneName(listing.zone) ?? '');
  return [level, zone].filter((part: string): boolean => part !== '').join(' · ');
}

export function sizeText(listing: PartyListing): string {
  return `${String(listing.size)}/${String(PARTY_LIMITS.size)}`;
}
