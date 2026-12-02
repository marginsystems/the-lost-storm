import type { PartyFrame, PartyListing, PartyMember, PartyNoteKind, PartyRefusal } from './party-protocol.ts';
import { PARTY_LIMITS } from './party-protocol.ts';

export const PARTY_MODEL = {
  someone: 'They',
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
  const key: string = nameKey(name);
  return state.members.find((member: PartyMember): boolean => nameKey(member.name) === key) ?? null;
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
      return `Party invite sent to ${name}.`;
    case 'joined':
      return self ? 'You joined the party.' : `${name} joined the party.`;
    case 'left':
      return `${name} left the party.`;
    case 'kicked':
      return self || !inParty(state) ? 'You were removed from the party.' : `${name} was removed from the party.`;
    case 'lead':
      return self ? 'You lead the party now.' : `${name} leads the party now.`;
    case 'declined':
      return `${name} declined your party invite.`;
    case 'expired':
      return `Your party invite to ${name} ran out.`;
    case 'disbanded':
      return name === '' ? 'The party disbanded.' : `${name} is gone, so the party disbanded.`;
  }
  return `${name} changed the party.`;
}

export function refusalText(reason: PartyRefusal, name: string | null): string {
  const who: string = name ?? PARTY_MODEL.someone;
  switch (reason) {
    case 'unsupported':
      return name === null ? 'Parties are not available here.' : `${name} cannot join parties yet.`;
    case 'no_such_player':
      return `No one is called ${who}.`;
    case 'offline':
      return `${who} is not online.`;
    case 'self':
      return 'That is you.';
    case 'in_party':
      return name === null ? 'You are already in a party.' : `${name} is already in a party.`;
    case 'full':
      return 'The party is full.';
    case 'not_leader':
      return 'Only the party leader can do that.';
    case 'not_in_party':
      return name === null ? 'You are not in a party.' : `${name} is not in your party.`;
    case 'ignored':
      return `${who} is not taking your invites.`;
    case 'slow_down':
      return 'Too fast. Wait a moment.';
    case 'expired':
      return 'That invite is gone.';
    case 'bad_text':
      return 'That line cannot be sent.';
    case 'name_needed':
      return 'Choose a name first.';
    case 'blocked':
      return 'That line was not sent.';
    case 'pending':
      return `${who} already has your invite.`;
    case 'closed':
      return 'That party is no longer open.';
  }
  return 'That did not work.';
}

export function invitedText(invite: PartyInvite): string {
  return invite.level === null ? `${invite.from} invites you to a party` : `${invite.from}, level ${String(invite.level)}, invites you to a party`;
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
        reserved: 'The Wayfarer will join you. Choose a floor at the Descent Table within two minutes.',
        home: 'The Wayfarer is in the Hideout.',
        left: 'The Wayfarer is staying with the rest of your party.',
        busy: 'The Wayfarer is already travelling with another party.',
        absent: 'Invite the Wayfarer while you are both in the Hideout.',
      };
      return { state, note: notes[frame.state] };
    }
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
