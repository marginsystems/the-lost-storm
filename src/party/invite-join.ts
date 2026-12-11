import { t } from '../../sim/text/translate.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import type { Live, LiveEvent } from '../backend/live.ts';
import type { PartyFlow } from './party-flow.ts';
import type { PartyMember, PartyNoteKind } from './party-protocol.ts';
import { clearStoredInvite, readStoredInvite } from './invite-link.ts';

export const INVITE_JOIN = {
  styleId: 'invite-join-style',
  bannerClass: 'title-invite-banner',
} as const;

export interface InviteJoinOptions {
  readonly live: Pick<Live, 'canParty' | 'subscribe'>;
  readonly party: Pick<PartyFlow, 'state' | 'available' | 'invite' | 'answer'>;
  readonly store: KeyValueStore;
  readonly selfName: () => string | null;
  readonly notify: (text: string) => void;
}

const END_NOTES: ReadonlySet<PartyNoteKind> = new Set<PartyNoteKind>(['declined', 'expired', 'left', 'kicked', 'disbanded']);

function sameName(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export function inviteBannerText(inviter: string): string {
  return t('{name} invited you to play together', { name: inviter });
}

export function startInviteJoin(options: InviteJoinOptions): () => void {
  const { live, party, store, selfName, notify } = options;
  let sentTo: string | null = null;

  const tryJoin = (): void => {
    const target: string | null = readStoredInvite(store);
    if (target === null || !party.available()) return;
    const own: string | null = selfName();
    if (own === null) return;
    if (sameName(own, target)) {
      clearStoredInvite(store);
      return;
    }
    const members: readonly PartyMember[] = party.state().members;
    if (members.some((member: PartyMember): boolean => sameName(member.name, target))) {
      clearStoredInvite(store);
      return;
    }
    if (members.length > 0) {
      clearStoredInvite(store);
      return;
    }
    if (sentTo !== null && sameName(sentTo, target)) return;
    if (party.invite(target)) {
      sentTo = target;
      clearStoredInvite(store);
      notify(t('Party invite sent to {name}.', { name: target }));
    }
  };

  return live.subscribe((event: LiveEvent): void => {
    if (event.type === 'gone') {
      sentTo = null;
      return;
    }
    if (event.type === 'welcome') {
      tryJoin();
      return;
    }
    if (event.type !== 'party') return;
    if (event.frame.type === 'party_refused') {
      if (sentTo !== null && (event.frame.name === null || sameName(event.frame.name, sentTo))) sentTo = null;
      return;
    }
    if (event.frame.type === 'party_note') {
      if (sentTo !== null && END_NOTES.has(event.frame.kind) && sameName(event.frame.name, sentTo)) sentTo = null;
      return;
    }
    if (event.frame.type === 'party_invited') {
      const target: string | null = readStoredInvite(store) ?? sentTo;
      if (target !== null && sameName(event.frame.from, target)) {
        clearStoredInvite(store);
        sentTo = null;
        party.answer(event.frame.id, true);
      }
      return;
    }
    if (event.frame.type === 'party_state' && event.frame.members.length > 0) {
      const target: string | null = readStoredInvite(store);
      if (target !== null && event.frame.members.some((member: PartyMember): boolean => sameName(member.name, target))) {
        clearStoredInvite(store);
        sentTo = null;
      }
    }
  });
}
