import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SaveData } from '../../sim/save.ts';
import { content, createMemoryStore, makeSave, storedLocal } from '../../test/backend-support.ts';
import { SAVE_KEY } from '../backend/local.ts';
import { parkedKey, parkedStore } from '../backend/roster-store.ts';
import { peekCharacter } from './character-peek.ts';
import type { PeekedCharacter } from './character-peek.ts';

void test('a parked character is read with its own body, gear and sheet, and the store is left as it was', (): void => {
  const store = createMemoryStore();
  const save: SaveData = makeSave(24, 0);
  store.write(parkedKey(SAVE_KEY, 'two'), storedLocal(save));
  const before: string = JSON.stringify([...store.entries]);
  const peeked: PeekedCharacter | null = peekCharacter(content, parkedStore(store, 'two'), 'Isolde', save.zone);
  assert.ok(peeked !== null);
  assert.equal(peeked.sheet.name, 'Isolde');
  assert.ok(peeked.sheet.hero.kind === 'known');
  assert.ok(peeked.sheet.hero.stats.length > 0);
  assert.equal(peeked.look.rig, content.player.heroes.find((entry): boolean => entry.id === peeked.hero)?.rig);
  assert.deepEqual(peeked.look.equipped.weapon?.base, save.equipped.weapon?.base);
  assert.equal(JSON.stringify([...store.entries]), before);
});

void test('a character with nothing parked on this device cannot be shown ahead', (): void => {
  assert.equal(peekCharacter(content, parkedStore(createMemoryStore(), 'two'), 'Isolde', 'camp'), null);
});
