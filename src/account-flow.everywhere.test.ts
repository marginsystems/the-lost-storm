import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../test/backend-support.ts';
import { ACCOUNT_NOTES, createAccountFlow } from './account-flow.ts';
import type { AccountFlow } from './account-flow.ts';
import type { AccountService, AccountState, EverywhereOutcome } from './backend/account.ts';
import type { AccountView } from './title-account.ts';

interface Run {
  readonly flow: AccountFlow;
  readonly shown: { readonly view: AccountView; readonly note: string }[];
  readonly calls: () => number;
  readonly reloads: () => number;
}

function run(initial: AccountState, outcome: EverywhereOutcome): Run {
  const shown: { readonly view: AccountView; readonly note: string }[] = [];
  let calls: number = 0;
  let reloads: number = 0;
  const account: AccountService = {
    load: (): Promise<AccountState> => Promise.resolve(initial),
    signIn: (): Promise<{ readonly kind: 'reload' }> => Promise.resolve({ kind: 'reload' }),
    signOut: (): Promise<'reload'> => Promise.resolve('reload'),
    signOutEverywhere: (): Promise<EverywhereOutcome> => {
      calls += 1;
      return Promise.resolve(outcome);
    },
    startEmail: (): Promise<{ readonly kind: 'unavailable' }> => Promise.resolve({ kind: 'unavailable' }),
    verifyEmail: (): Promise<{ readonly kind: 'reload' }> => Promise.resolve({ kind: 'reload' }),
  };
  const flow: AccountFlow = createAccountFlow({
    account,
    view: {
      show: (view: AccountView, note: string): void => {
        shown.push({ view, note });
      },
      signingIn: (): void => undefined,
    },
    timers: createFakeTimers(createFakeClock()).timers,
    showButton: (): Promise<boolean> => Promise.resolve(false),
    offerEmail: (): void => undefined,
    reload: (): void => {
      reloads += 1;
    },
    setBusy: (): void => undefined,
    beforeSignIn: (): void => undefined,
  });
  return { flow, shown, calls: (): number => calls, reloads: (): number => reloads };
}

const ADA: AccountState = { kind: 'signed-in', method: 'google', name: 'Ada', everywhere: true };

void test('sign out everywhere reloads this page on its new session', async (): Promise<void> => {
  const { flow, calls, reloads } = run(ADA, 'reload');
  await flow.start();
  await flow.signOutEverywhere();
  assert.deepEqual([calls(), reloads()], [1, 1]);
});

void test('a failed sign out everywhere stays signed in and says so', async (): Promise<void> => {
  const { flow, shown, reloads } = run(ADA, 'failed');
  await flow.start();
  await flow.signOutEverywhere();
  assert.equal(reloads(), 0);
  assert.deepEqual(shown.at(-1), { view: { kind: 'signed-in', method: 'google', name: 'Ada', everywhere: true }, note: ACCOUNT_NOTES.everywhereFailed });
});

void test('a guest, or a server that does not offer it, never signs out everywhere', async (): Promise<void> => {
  const guest: Run = run({ kind: 'guest', google: { clientId: 'client-1' }, email: null }, 'reload');
  await guest.flow.start();
  await guest.flow.signOutEverywhere();
  const older: Run = run({ ...ADA, everywhere: false }, 'reload');
  await older.flow.start();
  await older.flow.signOutEverywhere();
  assert.deepEqual([guest.calls(), older.calls()], [0, 0]);
});
