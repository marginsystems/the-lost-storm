import { t } from '../../sim/text/translate.ts';
import type { Live, LiveEvent } from '../backend/live.ts';
import type { PartyCopy } from '../copy/copy-flow.ts';
import type { SocialToasts } from '../hideout/social-toasts.ts';
import type { PartyFlow } from './party-flow.ts';
import { othersOf } from './party-model.ts';
import type { PartyMember } from './party-protocol.ts';

const PROMPT = { key: 'fight-together', durationMs: 30_000 } as const;

interface Offer {
  readonly name: string;
  readonly expiresAt: number;
}

export function startFightTogether(live: Pick<Live, 'subscribe'>, party: Pick<PartyFlow, 'state'>, copy: Pick<PartyCopy, 'available' | 'phase' | 'enter' | 'subscribe'>, toasts: Pick<SocialToasts, 'ask' | 'dismiss'>, now: () => number = Date.now): () => void {
  let offered: Offer | null = null;
  const clear = (): void => {
    if (offered === null) return;
    offered = null;
    toasts.dismiss(PROMPT.key);
  };
  const companion = (name: string): PartyMember | undefined => othersOf(party.state()).find((member: PartyMember): boolean => member.online && member.name === name);
  const ready = (): boolean => copy.available() && copy.phase().kind === 'off';
  const stop = copy.subscribe((): void => {
    if (!ready()) clear();
  });
  const unsubscribe = live.subscribe((event: LiveEvent): void => {
    if (event.type === 'gone') clear();
    if (event.type !== 'party') return;
    if (offered !== null && (now() >= offered.expiresAt || companion(offered.name) === undefined || !ready())) clear();
    if (event.frame.type !== 'party_note' || event.frame.kind !== 'joined' || !ready()) return;
    const name: string = event.frame.name;
    const member: PartyMember | undefined = party.state().members.some((entry: PartyMember): boolean => entry.you && entry.name === name)
      ? othersOf(party.state()).find((entry: PartyMember): boolean => entry.online)
      : companion(name);
    if (member === undefined || offered?.name === member.name) return;
    clear();
    const offer: Offer = { name: member.name, expiresAt: now() + PROMPT.durationMs };
    offered = offer;
    toasts.ask({
      key: PROMPT.key,
      tone: 'friend',
      title: t('Fight together?'),
      detail: t('Enter the same world as {name}.', { name: member.name }),
      expiresAt: offer.expiresAt,
      acceptLabel: t('Join'),
      declineLabel: t('Not now'),
      onAccept: (): void => {
        if (offered !== offer) return;
        offered = null;
        if (now() < offer.expiresAt && ready() && companion(offer.name) !== undefined) void copy.enter();
      },
      onDecline: (): void => {
        if (offered === offer) offered = null;
      },
    });
  });
  return (): void => {
    unsubscribe();
    stop();
    clear();
  };
}
