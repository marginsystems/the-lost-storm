import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { toSave } from '../../sim/save.ts';
import { createWorld } from '../../sim/world/create.ts';
import { SAVE_EPOCH } from '../backend/epoch.ts';
import { localSaveText, SAVE_KEY } from '../backend/local.ts';
import { parkedKey, parkedStore } from '../backend/roster-store.ts';
import { createCharacterChange } from './character-change.ts';
import type { CharacterChange, CharacterMove } from './character-change.ts';
import { peekCharacter } from './character-peek.ts';
import type { PeekedCharacter } from './character-peek.ts';

const content: Content = loadContent();

function parked(): PeekedCharacter {
  const world = createWorld(content, { now: 0, seed: 1, save: null, hero: 'woman' });
  world.player.level = 9;
  const text: string = localSaveText(toSave(world), SAVE_EPOCH);
  const store = { read: (key: string): string | null => (key === parkedKey(SAVE_KEY, 'second') ? text : null), write: (): boolean => true, remove: (): void => undefined };
  const peeked: PeekedCharacter | null = peekCharacter(content, parkedStore(store, 'second'), 'Isolde', world.zone.id);
  return peeked ?? assert.fail('the parked save was not read');
}

function turns(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

interface Later<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason: Error) => void;
}

function later<T>(): Later<T> {
  const ends: { resolve: (value: T) => void; reject: (reason: Error) => void } = { resolve: (): void => undefined, reject: (): void => undefined };
  const promise: Promise<T> = new Promise<T>((resolve: (value: T) => void, reject: (reason: Error) => void): void => {
    ends.resolve = resolve;
    ends.reject = reject;
  });
  return { promise, resolve: (value: T): void => ends.resolve(value), reject: (reason: Error): void => ends.reject(reason) };
}

interface Probe {
  readonly change: CharacterChange;
  readonly log: string[];
}

function probe(faded: () => Promise<void> = (): Promise<void> => Promise.resolve()): Probe {
  const log: string[] = [];
  return {
    log,
    change: createCharacterChange({
      begin: (): void => void log.push('begin'),
      light: (key: string): void => void log.push(`light ${key}`),
      foresee: (peeked: PeekedCharacter): void => void log.push(`stage ${peeked.hero}`),
      fade: (away: boolean): void => void log.push(away ? 'sheet out' : 'sheet in'),
      faded,
      preview: (peeked: PeekedCharacter): void => void log.push(`sheet ${peeked.sheet.name}`),
      settle: (): void => void log.push('settle'),
      end: (): void => void log.push('end'),
    }),
  };
}

void test('a parked character is read with the body, clothes and level it was left with', (): void => {
  const peeked: PeekedCharacter = parked();
  assert.deepEqual([peeked.hero, peeked.look.rig, peeked.sheet.name, peeked.sheet.hero.kind], ['woman', 'hero_mage', 'Isolde', 'known']);
  assert.notEqual(peeked.look.equipped.chest, null);
  assert.equal(peekCharacter(content, { read: (): null => null }, 'New', 'hall_of_time'), null);
});

void test('the card, the hero and the sheet all change at the click, while the server is still being asked', async (): Promise<void> => {
  const { change, log } = probe();
  const server: Later<boolean> = later<boolean>();
  const move: Promise<void> = change.move({ key: 'second', peeked: parked(), go: (): Promise<boolean> => server.promise });
  assert.deepEqual(log, ['begin', 'light second', 'stage woman', 'sheet out']);
  await turns();
  assert.deepEqual(log.slice(4), ['sheet Isolde', 'sheet in']);
  assert.equal(change.running, true);
  server.resolve(true);
  await move;
  assert.deepEqual([log.slice(6), change.running], [['settle', 'end'], false]);
});

void test('a pick made during a switch answers at once and runs after it, and only the latest one runs', async (): Promise<void> => {
  const { change, log } = probe();
  const first: Later<boolean> = later<boolean>();
  const went: string[] = [];
  const to = (key: string, wait: Promise<boolean>): CharacterMove => ({
    key,
    peeked: null,
    go: (): Promise<boolean> => {
      went.push(key);
      return wait;
    },
  });
  void change.move(to('a', first.promise));
  void change.move(to('b', Promise.resolve(true)));
  const newest: Promise<void> = change.move(to('c', Promise.resolve(true)));
  assert.ok(log.includes('light c'));
  assert.deepEqual(went, ['a']);
  first.resolve(true);
  await newest;
  assert.deepEqual([went, log.filter((line: string): boolean => line === 'settle' || line === 'end')], [['a', 'c'], ['settle', 'end']]);
});

void test('a character that is not on this device keeps the sheet away until it has loaded', async (): Promise<void> => {
  const { change, log } = probe();
  const server: Later<boolean> = later<boolean>();
  const move: Promise<void> = change.move({ key: 'cloud', peeked: null, go: (): Promise<boolean> => server.promise });
  await turns();
  assert.deepEqual(log, ['begin', 'light cloud', 'sheet out']);
  server.resolve(true);
  await move;
  assert.equal(log.at(-1), 'end');
});

void test('a switch that fails still hands the lobby back', async (): Promise<void> => {
  const { change, log } = probe();
  await assert.rejects(change.move({ key: 'second', peeked: null, go: (): Promise<boolean> => Promise.reject(new Error('no')) }));
  assert.deepEqual([log.slice(-2), change.running], [['settle', 'end'], false]);
});

void test('a switch that fails while the sheet is still leaving never shows the character it failed to reach', async (): Promise<void> => {
  const leaving: Later<void> = later<void>();
  const { change, log } = probe((): Promise<void> => leaving.promise);
  const move: Promise<void> = change.move({ key: 'second', peeked: parked(), go: (): Promise<boolean> => Promise.reject(new Error('no')) });
  const failed: Promise<void> = assert.rejects(move);
  await turns();
  assert.ok(!log.includes('settle'));
  leaving.resolve();
  await failed;
  assert.deepEqual(log, ['begin', 'light second', 'stage woman', 'sheet out', 'settle', 'end']);
});

void test('each pick answers for its own failure, and the lobby is handed back once', async (): Promise<void> => {
  const { change, log } = probe();
  const first: Later<boolean> = later<boolean>();
  const second: Later<boolean> = later<boolean>();
  const went: string[] = [];
  const to = (key: string, wait: Promise<boolean>): CharacterMove => ({
    key,
    peeked: null,
    go: (): Promise<boolean> => {
      went.push(key);
      return wait;
    },
  });
  const settled: Promise<PromiseSettledResult<void>[]> = Promise.allSettled([change.move(to('a', first.promise)), change.move(to('b', second.promise))]);
  first.resolve(true);
  await turns();
  assert.deepEqual([went, change.running, log.includes('settle')], [['a', 'b'], true, false]);
  second.reject(new Error('no'));
  assert.deepEqual((await settled).map((result: PromiseSettledResult<void>): string => result.status), ['fulfilled', 'rejected']);
  assert.deepEqual([log.filter((line: string): boolean => line === 'settle' || line === 'end'), change.running], [['settle', 'end'], false]);
});

void test('a pick waiting behind one that fails still runs', async (): Promise<void> => {
  const { change, log } = probe();
  const first: Later<boolean> = later<boolean>();
  const settled: Promise<PromiseSettledResult<void>[]> = Promise.allSettled([
    change.move({ key: 'a', peeked: null, go: (): Promise<boolean> => first.promise }),
    change.move({ key: 'b', peeked: parked(), go: (): Promise<boolean> => Promise.resolve(true) }),
  ]);
  first.reject(new Error('no'));
  assert.deepEqual((await settled).map((result: PromiseSettledResult<void>): string => result.status), ['rejected', 'fulfilled']);
  assert.deepEqual([log.slice(-4), change.running], [['sheet Isolde', 'sheet in', 'settle', 'end'], false]);
});
