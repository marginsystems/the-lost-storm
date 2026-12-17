import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createHarness, createSecondBrowser, makeSave } from '../../test/backend-support.ts';
import type { Harness } from '../../test/backend-support.ts';
import { must } from '../../test/support.ts';
import { createAccountService } from './account.ts';
import type { AccountService, AccountState } from './account.ts';
import { createApi } from './api.ts';
import type { Backend } from './backend.ts';
import { SAVE_KEY } from './local.ts';
import { parseSyncRecord, SYNC_KEY } from './sync-record.ts';
import type { SyncRecord } from './sync-record.ts';

const URL_A: string = 'http://localhost:8787';
const CLIENT_ID: string = 'client-1.apps.googleusercontent.com';

function serviceFor(harness: Harness): AccountService {
  return createAccountService({ serverUrl: URL_A, api: createApi(URL_A, harness.server.fetch, content), store: harness.store });
}

function record(harness: Harness): SyncRecord {
  return must(parseSyncRecord(harness.store.read(SYNC_KEY), URL_A), 'the sync record');
}

async function signedIn(harness: Harness, subject: string): Promise<AccountService> {
  const backend: Backend = harness.open();
  await backend.load();
  backend.save(makeSave(4, 10));
  await harness.timers.advance(1000);
  const service: AccountService = serviceFor(harness);
  const state: AccountState = await service.load();
  assert.ok(state.kind === 'guest');
  assert.deepEqual(await service.signIn(`google|${subject}|Ada`), { kind: 'reload' });
  return service;
}

void test('a signed-in browser is offered sign out everywhere, and a guest is not', async (): Promise<void> => {
  const harness: Harness = createHarness();
  harness.server.offerGoogle(CLIENT_ID);
  const service: AccountService = await signedIn(harness, 'ada');
  assert.deepEqual(await service.load(), { kind: 'signed-in', method: 'google', name: 'Ada', everywhere: true });
  const guest: Harness = createSecondBrowser(harness);
  await guest.open().load();
  assert.equal(await serviceFor(guest).signOutEverywhere(), 'failed');
});

void test('signing out everywhere keeps this browser signed in on a new token and stops the other browser without a guest copy', async (): Promise<void> => {
  const first: Harness = createHarness();
  first.server.offerGoogle(CLIENT_ID);
  const service: AccountService = await signedIn(first, 'ada');
  const second: Harness = createSecondBrowser(first);
  await signedIn(second, 'ada');
  const before: string = record(first).token;
  const accounts: number = first.server.accounts.length;
  assert.equal(await service.signOutEverywhere(), 'reload');
  assert.notEqual(record(first).token, before);
  assert.equal(record(first).accountId, record(second).accountId);
  assert.equal((await service.load()).kind, 'signed-in');
  const elsewhere: Backend = second.open();
  await elsewhere.load();
  assert.equal(elsewhere.state(), 'signed-out');
  assert.equal(second.store.read(SYNC_KEY), null);
  assert.equal(second.store.read(SAVE_KEY), null);
  elsewhere.save(makeSave(9, 10));
  await second.timers.advance(5000);
  assert.equal(elsewhere.state(), 'signed-out');
  assert.equal(first.server.accounts.length, accounts);
  assert.equal(second.store.read(SAVE_KEY), null);
  assert.equal((await first.open().load())?.level, 4);
});

void test('a device signed out while it holds progress the cloud lacks keeps that save on the device', async (): Promise<void> => {
  const first: Harness = createHarness();
  first.server.offerGoogle(CLIENT_ID);
  const service: AccountService = await signedIn(first, 'ada');
  const second: Harness = createSecondBrowser(first);
  await signedIn(second, 'ada');
  const playing: Backend = second.open();
  await playing.load();
  assert.equal(await service.signOutEverywhere(), 'reload');
  playing.save(makeSave(9, 10));
  await second.timers.advance(5000);
  assert.equal(playing.state(), 'signed-out');
  assert.equal(second.store.read(SYNC_KEY), null);
  assert.notEqual(second.store.read(SAVE_KEY), null);
  assert.equal((await first.open().load())?.level, 4);
});

void test('starting over on a device that was signed out makes no guest account and sends nothing', async (): Promise<void> => {
  const first: Harness = createHarness();
  first.server.offerGoogle(CLIENT_ID);
  const service: AccountService = await signedIn(first, 'ada');
  const second: Harness = createSecondBrowser(first);
  await signedIn(second, 'ada');
  assert.equal(await service.signOutEverywhere(), 'reload');
  const revoked: Backend = second.open();
  await revoked.load();
  assert.equal(revoked.state(), 'signed-out');
  const accounts: number = first.server.accounts.length;
  await revoked.reset();
  revoked.save(makeSave(2, 10));
  await second.timers.advance(5000);
  assert.equal(revoked.state(), 'signed-out');
  assert.equal(first.server.accounts.length, accounts);
  assert.equal(second.store.read(SYNC_KEY), null);
  assert.equal((await first.open().load())?.level, 4);
});
