import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveEvent, LiveListener } from '../backend/live.ts';
import type { ToastAskOptions } from '../hideout/social-toasts.ts';
import { GROUP_OFFER, startGroupOffers } from './group-offer.ts';
import { NO_PARTY } from './party-model.ts';
import type { PartyInvite } from './party-model.ts';
import type { PartyFrame } from './party-protocol.ts';

const OFFER: PartyFrame = { type: 'party_offer', name: 'Bo Reed', level: 7, expiresAt: 90_000 };

interface Rig {
  readonly asked: ToastAskOptions[];
  readonly dismissed: string[];
  readonly did: string[];
  readonly invites: PartyInvite[];
  emit(event: LiveEvent): void;
  frame(frame: PartyFrame): void;
}

function rig(): Rig {
  const asked: ToastAskOptions[] = [];
  const dismissed: string[] = [];
  const did: string[] = [];
  const invites: PartyInvite[] = [];
  const listeners: LiveListener[] = [];
  startGroupOffers({
    live: {
      subscribe: (listener: LiveListener): (() => void) => {
        listeners.push(listener);
        return (): void => undefined;
      },
    },
    party: {
      state: () => ({ ...NO_PARTY, invites }),
      invite: (name: string): boolean => did.push(`invite ${name}`) > 0,
      answer: (id: number, accept: boolean): boolean => did.push(`answer ${String(id)} ${String(accept)}`) > 0,
    },
    toasts: { ask: (options: ToastAskOptions): void => void asked.push(options), dismiss: (toast: string): void => void dismissed.push(toast) },
  });
  const emit = (event: LiveEvent): void => {
    for (const listener of listeners) listener(event);
  };
  return { asked, dismissed, did, invites, emit, frame: (frame: PartyFrame): void => emit({ type: 'party', frame }) };
}

void test('an offer names the other hero and their level, and one click invites them', (): void => {
  const r: Rig = rig();
  r.frame(OFFER);
  const [shown] = r.asked;
  assert.equal(shown?.title, 'Bo Reed, level 7, is here too');
  assert.equal(shown.acceptLabel, 'Group up');
  assert.equal(shown.expiresAt, 90_000);
  shown.onAccept();
  assert.deepEqual(r.did, ['invite Bo Reed']);
});

void test('an offer of a hero whose invite you already hold accepts that invite', (): void => {
  const r: Rig = rig();
  r.invites.push({ id: 12, from: 'Bo Reed', level: 7, expiresAt: 90_000 });
  r.frame({ type: 'party_invited', id: 12, from: 'Bo Reed', level: 7, expiresAt: 90_000 });
  r.frame(OFFER);
  assert.deepEqual(r.dismissed, []);
  r.asked[0]?.onAccept();
  assert.deepEqual(r.did, ['answer 12 true']);
});

void test('saying not now sends nothing', (): void => {
  const r: Rig = rig();
  r.frame(OFFER);
  r.asked[0]?.onDecline();
  assert.deepEqual(r.did, []);
  r.emit({ type: 'gone' });
  assert.deepEqual(r.dismissed, []);
});

void test('the offer goes away once there is a party, an invite from that hero, or no connection', (): void => {
  const ends: readonly LiveEvent[] = [
    { type: 'party', frame: { type: 'party_state', members: [{ name: 'Ash', leader: true, online: true, you: true, zone: null, level: 6 }], open: false } },
    { type: 'party', frame: { type: 'party_invited', id: 3, from: 'Bo Reed', level: 7, expiresAt: 90_000 } },
    { type: 'gone' },
  ];
  for (const end of ends) {
    const r: Rig = rig();
    r.frame(OFFER);
    r.emit(end);
    assert.deepEqual(r.dismissed, [GROUP_OFFER.toast]);
  }
});

void test('an invite from somebody else and an empty party leave the offer up', (): void => {
  const r: Rig = rig();
  r.frame(OFFER);
  r.frame({ type: 'party_invited', id: 3, from: 'Cy', level: 7, expiresAt: 90_000 });
  r.frame({ type: 'party_state', members: [], open: false });
  assert.deepEqual(r.dismissed, []);
});

void test('a late click on a card that is fading out leaves the newer offer to be taken back', (): void => {
  const r: Rig = rig();
  r.frame(OFFER);
  r.frame({ type: 'party_offer', name: 'Cy', level: 8, expiresAt: 95_000 });
  const [older] = r.asked;
  older?.onDecline();
  assert.deepEqual(r.dismissed, []);
  r.emit({ type: 'gone' });
  assert.deepEqual(r.dismissed, [GROUP_OFFER.toast]);
});

void test('a late group up on a card that is fading out invites nobody', (): void => {
  const replaced: Rig = rig();
  replaced.frame(OFFER);
  replaced.frame({ type: 'party_offer', name: 'Cy', level: 8, expiresAt: 95_000 });
  replaced.asked[0]?.onAccept();
  assert.deepEqual(replaced.did, []);
  replaced.asked[1]?.onAccept();
  assert.deepEqual(replaced.did, ['invite Cy']);
  const withdrawn: Rig = rig();
  withdrawn.frame(OFFER);
  withdrawn.emit({ type: 'gone' });
  withdrawn.asked[0]?.onAccept();
  assert.deepEqual(withdrawn.did, []);
});
