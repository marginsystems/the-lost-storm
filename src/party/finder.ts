import { key, t, tn } from '../../sim/text/translate.ts';
import type { PartyState } from './party-model.ts';
import { inParty, leads } from './party-model.ts';
import type { PartyListing } from './party-protocol.ts';
import { PARTY_LIMITS } from './party-protocol.ts';

export const FINDER = {
  refreshMs: 8000,
  title: key('Parties'),
  list: key('List my party'),
  listed: key('Listed'),
  unlisted: key('Not listed'),
  stop: key('Stop'),
  join: key('Join'),
  empty: key('No open parties. List yours so others can join.'),
  emptyListed: key('No other open parties yet. Yours is listed.'),
  emptyQuiet: key('No open parties right now.'),
} as const;

export type SelfRow = 'none' | 'list' | 'stop';

export function selfRow(state: PartyState): SelfRow {
  if (inParty(state) && !leads(state)) return 'none';
  if (state.open) return 'stop';
  return state.members.length < PARTY_LIMITS.size ? 'list' : 'none';
}

export function emptyText(row: SelfRow): string {
  switch (row) {
    case 'list':
      return t(FINDER.empty);
    case 'stop':
      return t(FINDER.emptyListed);
    case 'none':
      return t(FINDER.emptyQuiet);
  }
  return t(FINDER.emptyQuiet);
}

export function dueFind(expanded: boolean, askedAt: number | null, now: number): boolean {
  return expanded && (askedAt === null || now - askedAt >= FINDER.refreshMs);
}

export function summaryText(listings: readonly PartyListing[]): string {
  return listings.length === 0 ? '' : tn('{count} open', '{count} open', listings.length);
}

export function placeText(listing: PartyListing, zoneName: (zone: string) => string | null): string {
  const zone: string = listing.zone === null ? '' : (zoneName(listing.zone) ?? '');
  if (listing.level === null) return zone;
  return zone === '' ? t('Level {level}', { level: listing.level }) : t('Level {level} · {zone}', { level: listing.level, zone });
}

export function sizeText(listing: PartyListing): string {
  return `${String(listing.size)}/${String(PARTY_LIMITS.size)}`;
}
