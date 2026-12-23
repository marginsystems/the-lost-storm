import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SaveData } from '../../sim/save.ts';
import { content, createMemoryStore, makeSave, storedLocal } from '../../test/backend-support.ts';
import { SAVE_KEY } from '../backend/local.ts';
import { parkedKey, parkedStore } from '../backend/roster-store.ts';
import { peekCharacter } from './character-peek.ts';
import type { PeekedCharacter } from './character-peek.ts';
import type { LobbyHero, LobbyStat } from './lobby-sheet.ts';

function lifeOf(peeked: PeekedCharacter | null): number {
  const hero: LobbyHero | undefined = peeked?.sheet.hero;
  return hero?.kind === 'known' ? Number(hero.stats.find((stat: LobbyStat): boolean => stat.name === 'Life')?.value) : Number.NaN;
}

function peekLevel(level: number): PeekedCharacter | null {
  const store = createMemoryStore();
  const save: SaveData = makeSave(level, 0);
  store.write(parkedKey(SAVE_KEY, 'two'), storedLocal(save));
  return peekCharacter(content, parkedStore(store, 'two'), 'Isolde', save.zone);
}

void test('a parked character is read with its own body, gear and sheet, and the store is left as it was', (): void => {
  const store = createMemoryStore();
  const save: SaveData = makeSave(24, 0);
  store.write(parkedKey(SAVE_KEY, 'two'), storedLocal(save));
  const before: string = JSON.stringify([...store.entries]);
  const peeked: PeekedCharacter | null = peekCharacter(content, parkedStore(store, 'two'), 'Isolde', save.zone);
  assert.ok(peeked !== null);
  assert.equal(peeked.sheet.name, 'Isolde');
  assert.ok(lifeOf(peeked) > lifeOf(peekLevel(2)));
  assert.equal(peeked.look.rig, content.player.heroes.find((entry): boolean => entry.id === peeked.hero)?.rig);
  assert.deepEqual(peeked.look.equipped.weapon?.base, save.equipped.weapon?.base);
  assert.equal(JSON.stringify([...store.entries]), before);
});

void test('a character with nothing parked on this device cannot be shown ahead', (): void => {
  assert.equal(peekCharacter(content, parkedStore(createMemoryStore(), 'two'), 'Isolde', 'camp'), null);
});
