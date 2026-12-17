import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../test/backend-support.ts';
import type { FakeTimers } from '../test/backend-support.ts';
import { ACCOUNT_NOTES, createAccountFlow } from './account-flow.ts';
import type { AccountFlow } from './account-flow.ts';
import type { AccountService, AccountState, EmailOffer } from './backend/account.ts';
import type { DeviceCode } from './backend/device-api.ts';
import type { DeviceClaim, DeviceSignIn, DeviceStart } from './backend/device-sign-in.ts';
import type { TextParams } from '../sim/text/translate.ts';
import type { AccountView, SigningIn } from './title-account.ts';

interface Shown {
  readonly view: AccountView;
  readonly note: string;
  readonly values: TextParams;
}

interface Stage {
  readonly flow: AccountFlow;
  readonly shown: Shown[];
  readonly signing: SigningIn[];
  readonly busy: boolean[];
  readonly opened: string[];
  readonly order: string[];
  readonly offers: (EmailOffer | null)[];
  readonly googleAsked: () => number;
  readonly claims: () => number;
  readonly reloads: () => number;
  readonly timers: FakeTimers;
}

const CODE: DeviceCode = { code: 'K7QM-3XPD', secret: 'secret-secret-secret', expiresInMs: 6000, intervalMs: 2000 };
const GUEST: AccountState = { kind: 'guest', google: { clientId: 'client-1' }, email: { siteKey: 'site-key' } };

function settle(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

function stage(claims: readonly DeviceClaim[], started: DeviceStart = { kind: 'started', device: CODE }): Stage {
  const shown: Shown[] = [];
  const signing: SigningIn[] = [];
  const busy: boolean[] = [];
  const opened: string[] = [];
  const order: string[] = [];
  const offers: (EmailOffer | null)[] = [];
  let googleAsked: number = 0;
  let claimed: number = 0;
  let reloads: number = 0;
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const account: AccountService = {
    load: (): Promise<AccountState> => Promise.resolve(GUEST),
    signIn: (): Promise<{ readonly kind: 'reload' }> => Promise.resolve({ kind: 'reload' }),
    signOut: (): Promise<'reload'> => Promise.resolve('reload'),
    signOutEverywhere: (): Promise<'reload'> => Promise.resolve('reload'),
    startEmail: (): Promise<{ readonly kind: 'unavailable' }> => Promise.resolve({ kind: 'unavailable' }),
    verifyEmail: (): Promise<{ readonly kind: 'reload' }> => Promise.resolve({ kind: 'reload' }),
  };
  const device: DeviceSignIn = {
    start: (): Promise<DeviceStart> => {
      order.push('start');
      return Promise.resolve(started);
    },
    claim: (): Promise<DeviceClaim> => {
      const claim: DeviceClaim = claims[claimed] ?? { kind: 'pending' };
      claimed += 1;
      return Promise.resolve(claim);
    },
  };
  const flow: AccountFlow = createAccountFlow({
    account,
    view: {
      show: (view: AccountView, note: string, values: TextParams = {}): void => {
        shown.push({ view, note, values });
      },
      signingIn: (state: SigningIn): void => {
        signing.push(state);
      },
    },
    timers: timers.timers,
    reload: (): void => {
      reloads += 1;
    },
    setBusy: (next: boolean): void => {
      busy.push(next);
    },
    beforeSignIn: (): void => {
      order.push('save');
    },
    showButton: (): Promise<boolean> => {
      googleAsked += 1;
      return Promise.resolve(true);
    },
    offerEmail: (offer: EmailOffer | null): void => {
      offers.push(offer);
    },
    browser: {
      device,
      open: (code: string): void => {
        opened.push(code);
      },
    },
  });
  return { flow, shown, signing, busy, opened, order, offers, googleAsked: (): number => googleAsked, claims: (): number => claimed, reloads: (): number => reloads, timers };
}

async function pollOnce(at: Stage): Promise<void> {
  await at.timers.advance(CODE.intervalMs);
  await settle();
}

void test('in the app a guest is offered only the browser sign-in, never Google or email', async (): Promise<void> => {
  const at: Stage = stage([]);
  await at.flow.start();
  assert.deepEqual(at.shown, [{ view: { kind: 'browser' }, note: '', values: {} }]);
  assert.equal(at.googleAsked(), 0);
  assert.deepEqual(at.offers, [null]);
});

void test('asking saves first, opens the browser on the code, shows the code and holds the title', async (): Promise<void> => {
  const at: Stage = stage([]);
  await at.flow.start();
  await at.flow.askBrowser();
  assert.deepEqual(at.order, ['save', 'start']);
  assert.deepEqual(at.opened, ['K7QM-3XPD']);
  assert.deepEqual(at.shown.at(-1), { view: { kind: 'browser' }, note: ACCOUNT_NOTES.browserWaiting, values: { code: 'K7QM-3XPD' } });
  assert.deepEqual(at.busy, [true]);
  assert.deepEqual(at.signing, ['idle', 'asking']);
});

void test('an approval found by a later poll reloads into the signed-in account', async (): Promise<void> => {
  const at: Stage = stage([{ kind: 'pending' }, { kind: 'reload' }]);
  await at.flow.start();
  await at.flow.askBrowser();
  assert.equal(at.claims(), 0);
  await pollOnce(at);
  assert.equal(at.reloads(), 0);
  await pollOnce(at);
  assert.equal(at.reloads(), 1);
  assert.equal(at.timers.pending(), 0);
});

void test('the wait ends when the code runs out, and the title is free again', async (): Promise<void> => {
  const at: Stage = stage([]);
  await at.flow.start();
  await at.flow.askBrowser();
  await pollOnce(at);
  await pollOnce(at);
  await pollOnce(at);
  assert.equal(at.claims(), 3);
  assert.equal(at.timers.pending(), 0);
  assert.deepEqual(at.busy, [true, false]);
  assert.deepEqual(at.shown.at(-1), { view: { kind: 'browser' }, note: ACCOUNT_NOTES.browserExpired, values: {} });
});

void test('pressing the button again while waiting cancels the wait', async (): Promise<void> => {
  const at: Stage = stage([]);
  await at.flow.start();
  await at.flow.askBrowser();
  await at.flow.askBrowser();
  assert.equal(at.timers.pending(), 0);
  assert.deepEqual(at.busy, [true, false]);
  assert.deepEqual(at.shown.at(-1), { view: { kind: 'browser' }, note: ACCOUNT_NOTES.none, values: {} });
  await pollOnce(at);
  assert.equal(at.claims(), 0);
});

void test('a server without the flow says sign-in did not work and frees the title', async (): Promise<void> => {
  const at: Stage = stage([], { kind: 'unavailable' });
  await at.flow.start();
  await at.flow.askBrowser();
  assert.deepEqual(at.opened, []);
  assert.deepEqual(at.busy, [true, false]);
  assert.deepEqual(at.shown.at(-1), { view: { kind: 'browser' }, note: ACCOUNT_NOTES.failed, values: {} });
});

void test('an approval that could not be stored says sign-in did not work', async (): Promise<void> => {
  const at: Stage = stage([{ kind: 'failed' }]);
  await at.flow.start();
  await at.flow.askBrowser();
  await pollOnce(at);
  assert.equal(at.reloads(), 0);
  assert.deepEqual(at.shown.at(-1), { view: { kind: 'browser' }, note: ACCOUNT_NOTES.failed, values: {} });
});
