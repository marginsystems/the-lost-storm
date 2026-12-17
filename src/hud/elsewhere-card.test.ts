import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AccountState, EverywhereOutcome } from '../backend/account.ts';
import { notYouFor } from './elsewhere-card.ts';
import type { NotYou } from './elsewhere-card.ts';

function account(state: AccountState, outcome: EverywhereOutcome): { load: () => Promise<AccountState>; signOutEverywhere: () => Promise<EverywhereOutcome> } {
  return { load: (): Promise<AccountState> => Promise.resolve(state), signOutEverywhere: (): Promise<EverywhereOutcome> => Promise.resolve(outcome) };
}

async function offered(state: AccountState): Promise<boolean> {
  return (await notYouFor(account(state, 'reload'))?.offered()) === true;
}

void test('the card offers Not you only to a signed-in player on a server that signs out everywhere', async (): Promise<void> => {
  assert.equal(await offered({ kind: 'signed-in', method: 'google', name: 'Ada', everywhere: true }), true);
  assert.equal(await offered({ kind: 'signed-in', method: 'google', name: 'Ada', everywhere: false }), false);
  assert.equal(await offered({ kind: 'hidden' }), false);
  assert.equal(notYouFor(null), null);
});

void test('the card plays here only when signing out everywhere worked', async (): Promise<void> => {
  const ada: AccountState = { kind: 'signed-in', method: 'google', name: 'Ada', everywhere: true };
  const worked: NotYou | null = notYouFor(account(ada, 'reload'));
  const failed: NotYou | null = notYouFor(account(ada, 'failed'));
  assert.deepEqual([await worked?.signOutEverywhere(), await failed?.signOutEverywhere()], [true, false]);
});
