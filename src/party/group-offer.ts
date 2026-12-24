import { key, t } from '../../sim/text/translate.ts';
import type { Live, LiveEvent } from '../backend/live.ts';
import type { SocialToasts } from '../hideout/social-toasts.ts';
import type { PartyFlow } from './party-flow.ts';
import type { PartyInvite } from './party-model.ts';
import type { PartyFrame } from './party-protocol.ts';

export const GROUP_OFFER = {
  toast: 'group-offer',
  title: key('{name}, level {level}, is here too'),
  detail: key('You are close in level. Fight together?'),
  accept: key('Group up'),
  decline: key('Not now'),
} as const;

export interface GroupOfferParts {
  readonly live: Pick<Live, 'subscribe'>;
  readonly party: Pick<PartyFlow, 'state' | 'invite' | 'answer'>;
  readonly toasts: Pick<SocialToasts, 'ask' | 'dismiss'>;
}

export function startGroupOffers(parts: GroupOfferParts): () => void {
  const { party, toasts } = parts;
  let offered: string | null = null;

  const withdraw = (): void => {
    if (offered === null) return;
    offered = null;
    toasts.dismiss(GROUP_OFFER.toast);
  };

  const answered = (name: string): void => {
    if (offered === name) offered = null;
  };

  const groupUp = (name: string): void => {
    if (offered !== name) return;
    offered = null;
    const invite: PartyInvite | undefined = party.state().invites.find((held: PartyInvite): boolean => held.from === name);
    if (invite === undefined) party.invite(name);
    else party.answer(invite.id, true);
  };

  const hear = (frame: PartyFrame): void => {
    switch (frame.type) {
      case 'party_offer': {
        const { name, level, expiresAt } = frame;
        offered = name;
        toasts.ask({
          key: GROUP_OFFER.toast,
          tone: 'friend',
          title: t(GROUP_OFFER.title, { name, level }),
          detail: t(GROUP_OFFER.detail),
          expiresAt,
          acceptLabel: t(GROUP_OFFER.accept),
          declineLabel: t(GROUP_OFFER.decline),
          onAccept: (): void => groupUp(name),
          onDecline: (): void => answered(name),
        });
        return;
      }
      case 'party_state':
        if (frame.members.length > 0) withdraw();
        return;
      case 'party_invited':
        if (frame.from === offered) withdraw();
        return;
      case 'party_found':
      case 'party_note':
      case 'party_refused':
      case 'party_said':
      case 'party_wayfarer':
      case 'party_wayfarer_pose':
        return;
    }
  };

  return parts.live.subscribe((event: LiveEvent): void => {
    if (event.type === 'gone') withdraw();
    if (event.type === 'party') hear(event.frame);
  });
}
