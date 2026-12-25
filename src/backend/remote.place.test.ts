import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createHarness, makeSave } from '../../test/backend-support.ts';
import type { Harness, ServerAccount } from '../../test/backend-support.ts';
import { must } from '../../test/support.ts';
import { createCharacterDesk } from '../lobby/character-desk.ts';
import type { CharacterDesk, CreateCheck } from '../lobby/character-desk.ts';
import type { Backend } from './backend.ts';
import { createCharactersApi } from './characters-api.ts';
import type { CharactersApi, CreateResult, ListResult } from './characters-api.ts';
import { PLACE_SEEKER } from './place-seeker.ts';
import { activeSlot } from './roster.ts';
import { loadRoster, reconcileRoster } from './roster-store.ts';
import type { RosterPlace } from './roster-store.ts';
import { parseSyncRecord, serializeSyncRecord, SYNC_KEY } from './sync-record.ts';
import type { SyncRecord } from './sync-record.ts';

const URL_A: string = 'http://localhost:8787';
const NAMING_LIMIT: number = 429;
const CREATE: { readonly method: string; readonly path: string } = { method: 'POST', path: '/v1/characters' };

function placeOf(harness: Harness): RosterPlace {
  return { store: harness.store, serverUrl: URL_A, extraKeys: [] };
}

function limitNames(harness: Harness, times: number): void {
  for (let n: number = 0; n < times; n += 1) harness.server.plan(NAMING_LIMIT, { 'Retry-After': '3600' }, CREATE.method, CREATE.path);
}

function login(harness: Harness): ServerAccount {
  return must(harness.server.accounts[0], 'the login account');
}

async function save(harness: Harness, backend: Backend, level: number, afterMs: number): Promise<void> {
  harness.clock.now += afterMs;
  backend.save(makeSave(level, 0), { urgent: true });
  await harness.timers.advance(0);
  await harness.timers.advance(0);
}

async function opened(harness: Harness, name: string, refusals: number): Promise<Backend> {
  const first: Backend = harness.open();
  await first.load();
  await save(harness, first, 5, 0);
  login(harness).character = 'Grey Heron';
  first.close();
  const desk: CharacterDesk = createCharacterDesk({ content, place: placeOf(harness), api: createCharactersApi(URL_A, harness.server.fetch), random: (): number => 0.5 });
  limitNames(harness, refusals);
  const check: CreateCheck = await desk.check(name);
  assert.deepEqual(check, { kind: 'ready', name, id: null });
  assert.equal(desk.open(name, null), true);
  const second: Backend = harness.open();
  await second.load();
  return second;
}

function levelOf(harness: Harness, name: string): number | null {
  return harness.server.characterOf(name).save?.level ?? null;
}

void test('a hero opened while the server took no more names gets its place during play, and the save that was waiting goes up', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const backend: Backend = await opened(harness, 'Bright Reed', 3);
  await save(harness, backend, 2, 0);
  assert.equal(harness.server.live(login(harness)).length, 1);
  assert.equal(backend.state(), 'offline');
  await save(harness, backend, 3, PLACE_SEEKER.firstWaitMs);
  await harness.timers.advance(0);
  assert.equal(levelOf(harness, 'Bright Reed'), 3);
  assert.equal(backend.state(), 'cloud');
  assert.equal(login(harness).save?.level, 5);
  const id: string = harness.server.characterOf('Bright Reed').accountId;
  assert.equal(activeSlot(loadRoster(harness.store)).id, id);
  assert.equal(parseSyncRecord(harness.store.read(SYNC_KEY), URL_A)?.token, `token-1.${id}`);
  await save(harness, backend, 4, 1000);
  assert.equal(levelOf(harness, 'Bright Reed'), 4);
  assert.equal((await harness.open().load())?.level, 4);
});

void test('while the server still takes no names, the hero asks at most once in every wait', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const backend: Backend = await opened(harness, 'Bright Reed', 9);
  const before: number = harness.server.count(CREATE.method, CREATE.path);
  const saveUpTo = async (level: number): Promise<void> => {
    if (level < 2) return;
    await saveUpTo(level - 1);
    await save(harness, backend, level, 1000);
  };
  await saveUpTo(12);
  assert.equal(harness.server.count(CREATE.method, CREATE.path), before + 1);
});

void test('a hero the lobby found a place for while it was open saves there without a reload', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const backend: Backend = await opened(harness, 'Bright Reed', 2);
  await reconcileRoster(placeOf(harness), createCharactersApi(URL_A, harness.server.fetch), AbortSignal.timeout(1000), 'live');
  await save(harness, backend, 6, 0);
  await harness.timers.advance(0);
  assert.equal(levelOf(harness, 'Bright Reed'), 6);
  assert.equal(harness.server.live(login(harness)).length, 2);
});

void test('a hero whose player reloads before it had a place brings its levels along', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const backend: Backend = await opened(harness, 'Bright Reed', 3);
  await save(harness, backend, 7, 0);
  assert.equal(harness.server.live(login(harness)).length, 1);
  backend.close();
  assert.equal((await harness.open().load())?.level, 7);
  await harness.timers.advance(0);
  assert.equal(levelOf(harness, 'Bright Reed'), 7);
});

void test('two requests for a place at the same moment make one character, not two', async (): Promise<void> => {
  const harness: Harness = createHarness();
  await opened(harness, 'Bright Reed', 2);
  const api: CharactersApi = createCharactersApi(URL_A, harness.server.fetch);
  const seat = (): Promise<unknown> => reconcileRoster(placeOf(harness), api, AbortSignal.timeout(1000), 'live');
  await Promise.all([seat(), seat()]);
  assert.equal(harness.server.live(login(harness)).length, 2);
  assert.equal(activeSlot(loadRoster(harness.store)).id, harness.server.characterOf('Bright Reed').accountId);
});

void test('a taken name is not made again under another one while the server cannot say who holds it', async (): Promise<void> => {
  const harness: Harness = createHarness();
  await opened(harness, 'Bright Reed', 2);
  const api: CharactersApi = createCharactersApi(URL_A, harness.server.fetch);
  let lists: number = 0;
  const flaky: CharactersApi = {
    ...api,
    list: async (token: string, signal: AbortSignal): Promise<ListResult> => {
      lists += 1;
      const answer: ListResult = lists === 2 ? { kind: 'retry', afterMs: null } : await api.list(token, signal);
      if (lists === 1) await api.create(token, 'Bright Reed', signal);
      return answer;
    },
  };
  await reconcileRoster(placeOf(harness), flaky, AbortSignal.timeout(1000), 'live');
  assert.equal(harness.server.live(login(harness)).length, 2);
  assert.equal(activeSlot(loadRoster(harness.store)).id, null);
  await reconcileRoster(placeOf(harness), flaky, AbortSignal.timeout(1000), 'live');
  assert.equal(harness.server.live(login(harness)).length, 2);
  assert.equal(activeSlot(loadRoster(harness.store)).id, harness.server.characterOf('Bright Reed').accountId);
});

async function signedInElsewhere(during: 'list' | 'create'): Promise<{ readonly harness: Harness; readonly roster: string | null }> {
  const harness: Harness = createHarness();
  await opened(harness, 'Bright Reed', 2);
  const api: CharactersApi = createCharactersApi(URL_A, harness.server.fetch);
  const changeAccount = (): void => {
    const held: SyncRecord = must(parseSyncRecord(harness.store.read(SYNC_KEY), URL_A), 'the sync record');
    harness.store.write(SYNC_KEY, serializeSyncRecord({ ...held, accountId: 'account-other', token: 'token-other' }));
  };
  const watched: CharactersApi = {
    ...api,
    list: async (token: string, signal: AbortSignal): Promise<ListResult> => {
      const answer: ListResult = await api.list(token, signal);
      if (during === 'list') changeAccount();
      return answer;
    },
    create: async (token: string, name: string, signal: AbortSignal): Promise<CreateResult> => {
      const answer: CreateResult = await api.create(token, name, signal);
      if (during === 'create') changeAccount();
      return answer;
    },
  };
  await reconcileRoster(placeOf(harness), watched, AbortSignal.timeout(1000), 'live');
  return { harness, roster: activeSlot(loadRoster(harness.store)).id };
}

void test('a place asked for by one account is never written into the characters of another', async (): Promise<void> => {
  const listed = await signedInElsewhere('list');
  assert.equal(listed.roster, null);
  assert.equal(listed.harness.server.live(login(listed.harness)).length, 1);
  const created = await signedInElsewhere('create');
  assert.equal(created.roster, null);
  assert.equal(created.harness.server.live(login(created.harness)).length, 2);
});

void test('a character deleted on another device is not made again by a game that still plays it', async (): Promise<void> => {
  const harness: Harness = createHarness();
  const backend: Backend = await opened(harness, 'Bright Reed', 1);
  await save(harness, backend, 2, 0);
  const gone: ServerAccount = harness.server.characterOf('Bright Reed');
  gone.retired = true;
  gone.character = null;
  await save(harness, backend, 3, 1000);
  await harness.timers.advance(0);
  assert.equal(harness.server.live(login(harness)).length, 1);
});
