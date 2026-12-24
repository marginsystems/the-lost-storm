import { key, t } from '../../sim/text/translate.ts';
import type { PartyFrame, PartyListing, PartyMember, PartyNoteKind, PartyRefusal } from './party-protocol.ts';
import { PARTY_LIMITS } from './party-protocol.ts';

export const PARTY_MODEL = {
  someone: key('They'),
} as const;

export interface PartyInvite {
  readonly id: number;
  readonly from: string;
  readonly level: number | null;
  readonly expiresAt: number;
}

export interface PartyState {
  readonly members: readonly PartyMember[];
  readonly invites: readonly PartyInvite[];
  readonly open: boolean;
  readonly found: readonly PartyListing[];
}

export const NO_PARTY: PartyState = { members: [], invites: [], open: false, found: [] };

export type PartyStanding = 'ready' | 'unsupported' | 'member' | 'not_leader' | 'full';

export interface PartyStep {
  readonly state: PartyState;
  readonly note: string | null;
}

function nameKey(name: string): string {
  return name.toLowerCase().replaceAll(/\s+/g, '');
}

export function selfOf(state: PartyState): PartyMember | null {
  return state.members.find((member: PartyMember): boolean => member.you) ?? null;
}

export function othersOf(state: PartyState): readonly PartyMember[] {
  return state.members.filter((member: PartyMember): boolean => !member.you);
}

export function inParty(state: PartyState): boolean {
  return state.members.length > 0;
}

export function leads(state: PartyState): boolean {
  return selfOf(state)?.leader === true;
}

export function memberNamed(state: PartyState, name: string): PartyMember | null {
  const wanted: string = nameKey(name);
  return state.members.find((member: PartyMember): boolean => nameKey(member.name) === wanted) ?? null;
}

export function partyStanding(state: PartyState, available: boolean, name: string): PartyStanding {
  if (!available) return 'unsupported';
  if (memberNamed(state, name) !== null) return 'member';
  if (!inParty(state)) return 'ready';
  if (!leads(state)) return 'not_leader';
  return state.members.length >= PARTY_LIMITS.size ? 'full' : 'ready';
}

function isSelf(state: PartyState, name: string): boolean {
  const self: PartyMember | null = selfOf(state);
  return self !== null && nameKey(self.name) === nameKey(name);
}

export function noteText(state: PartyState, kind: PartyNoteKind, name: string): string {
  const self: boolean = isSelf(state, name);
  switch (kind) {
    case 'invited':
      return t('Party invite sent to {name}.', { name });
    case 'joined':
      return self ? t('You joined the party.') : t('{name} joined the party.', { name });
    case 'left':
      return t('{name} left the party.', { name });
    case 'kicked':
      return self || !inParty(state) ? t('You were removed from the party.') : t('{name} was removed from the party.', { name });
    case 'lead':
      return self ? t('You lead the party now.') : t('{name} leads the party now.', { name });
    case 'declined':
      return t('{name} declined your party invite.', { name });
    case 'expired':
      return t('Your party invite to {name} ran out.', { name });
    case 'disbanded':
      return name === '' ? t('The party disbanded.') : t('{name} left, so the party disbanded.', { name });
  }
  return t('{name} changed the party.', { name });
}

export function refusalText(reason: PartyRefusal, name: string | null): string {
  const who: string = name ?? t(PARTY_MODEL.someone);
  switch (reason) {
    case 'unsupported':
      return name === null ? t('Parties are not available here.') : t('{name} cannot join parties yet.', { name });
    case 'no_such_player':
      return t('No one is called {name}.', { name: who });
    case 'offline':
      return t('{name} is not online.', { name: who });
    case 'self':
      return t('That is you.');
    case 'in_party':
      return name === null ? t('You are already in a party.') : t('{name} is already in a party.', { name });
    case 'full':
      return t('The party is full.');
    case 'not_leader':
      return t('Only the party leader can do that.');
    case 'not_in_party':
      return name === null ? t('You are not in a party.') : t('{name} is not in your party.', { name });
    case 'ignored':
      return t('{name} is not taking your invites.', { name: who });
    case 'slow_down':
      return t('Too fast. Wait a moment.');
    case 'expired':
      return t('That invite is gone.');
    case 'bad_text':
      return t('That line cannot be sent.');
    case 'name_needed':
      return t('Choose a name first.');
    case 'blocked':
      return t('That line was not sent.');
    case 'pending':
      return t('{name} already has your invite.', { name: who });
    case 'closed':
      return name === null ? t('That party is no longer open.') : t("{name}'s party is no longer open.", { name });
  }
  return t('That did not work.');
}

export function invitedText(invite: PartyInvite): string {
  return invite.level === null ? t('{name} invites you to a party', { name: invite.from }) : t('{name}, level {level}, invites you to a party', { name: invite.from, level: invite.level });
}

function withInvite(state: PartyState, invite: PartyInvite): PartyState {
  const others: readonly PartyInvite[] = state.invites.filter((held: PartyInvite): boolean => held.id !== invite.id && nameKey(held.from) !== nameKey(invite.from));
  return { ...state, invites: [...others, invite].slice(-PARTY_LIMITS.invites) };
}

function notOurs(found: readonly PartyListing[], members: readonly PartyMember[]): readonly PartyListing[] {
  const ours: ReadonlySet<string> = new Set<string>(members.map((member: PartyMember): string => nameKey(member.name)));
  const kept: readonly PartyListing[] = found.filter((listing: PartyListing): boolean => !ours.has(nameKey(listing.name)));
  return kept.length === found.length ? found : kept;
}

function withoutListing(state: PartyState, reason: PartyRefusal, name: string | null): PartyState {
  if (name === null || (reason !== 'closed' && reason !== 'full')) return state;
  const found: readonly PartyListing[] = state.found.filter((listing: PartyListing): boolean => listing.name !== name);
  return found.length === state.found.length ? state : { ...state, found };
}

export function partyStep(state: PartyState, frame: PartyFrame): PartyStep {
  switch (frame.type) {
    case 'party_state':
      return { state: frame.members.length > 0 ? { ...state, members: frame.members, invites: [], open: frame.open, found: notOurs(state.found, frame.members) } : { ...state, members: [], open: frame.open }, note: null };
    case 'party_found':
      return { state: { ...state, found: notOurs(frame.parties, state.members) }, note: null };
    case 'party_invited':
      return { state: withInvite(state, { id: frame.id, from: frame.from, level: frame.level, expiresAt: frame.expiresAt }), note: null };
    case 'party_note':
      return { state, note: noteText(state, frame.kind, frame.name) };
    case 'party_refused':
      return { state: withoutListing(state, frame.reason, frame.name), note: refusalText(frame.reason, frame.name) };
    case 'party_wayfarer': {
      const notes = {
        reserved: t('The Wayfarer will join you. Choose a floor at the Descent Table within two minutes.'),
        home: t('The Wayfarer is in the Hideout.'),
        left: t('The Wayfarer is staying with the rest of your party.'),
        busy: t('The Wayfarer is already travelling with another party.'),
        absent: t('Invite the Wayfarer while you are both in the Hideout.'),
      };
      return { state, note: notes[frame.state] };
    }
    case 'party_offer':
    case 'party_wayfarer_pose':
    case 'party_said':
      return { state, note: null };
  }
  return { state, note: null };
}

export function answered(state: PartyState, id: number): PartyState {
  const invites: readonly PartyInvite[] = state.invites.filter((invite: PartyInvite): boolean => invite.id !== id);
  return invites.length === state.invites.length ? state : { ...state, invites };
}

export function expireInvites(state: PartyState, now: number): PartyState {
  const invites: readonly PartyInvite[] = state.invites.filter((invite: PartyInvite): boolean => invite.expiresAt > now);
  return invites.length === state.invites.length ? state : { ...state, invites };
}

export function firstInvite(state: PartyState): PartyInvite | null {
  return state.invites[0] ?? null;
}
