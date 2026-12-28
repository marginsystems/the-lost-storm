import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { SaveData } from '../../sim/save.ts';
import { parseSaveText, toSave } from '../../sim/save.ts';
import { adoptWorld } from '../../sim/world/adopt.ts';
import { createWorld } from '../../sim/world/create.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { GroundItem, ItemInstance, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { knownBooks, noticeBooks } from './book-notices.ts';

const content: Content = loadContent();
const STEP = { dt: 1 / 60, limit: 15 } as const;

function until(world: World, done: () => boolean): void {
  for (let time: number = 0; !done() && time < STEP.limit; time += STEP.dt) stepWorld(world, [], STEP.dt);
  assert.ok(done());
}

function takeJournal(world: World): void {
  const journal = (): GroundItem | undefined => world.ground.find((ground: GroundItem): boolean => ground.find === 'journal');
  until(world, (): boolean => journal() !== undefined);
  stepWorld(world, [{ type: 'pickup', groundId: must(journal(), 'journal').id }], STEP.dt);
  until(world, (): boolean => world.player.flags['first_choice'] === 'took_journal');
  assert.equal(world.player.flags['opening'], 'begun');
}

function saveOf(world: World): SaveData {
  return must(parseSaveText(content, JSON.stringify(toSave(world))), 'saved character');
}

function closeJournal(world: World): void {
  stepWorld(world, [{ type: 'read', book: 'journal', page: 'do_not' }], STEP.dt);
  assert.equal(world.player.flags['opening'], 'read');
}

void test('Continue retries an interrupted journal after wake and cover, and closing it reveals the blade', (): void => {
  const first: World = createWorld(content, { seed: 4, opening: true, hero: 'man', save: null });
  takeJournal(first);
  const world: World = createWorld(content, { seed: 5, opening: true, save: saveOf(first) });
  const shown: string[] = [];
  const open = (item: ItemInstance): boolean => {
    shown.push(item.base);
    return true;
  };
  let books: Set<number> = knownBooks(world);
  books = noticeBooks(world, books, false, open);
  until(world, (): boolean => world.wake === null);
  books = noticeBooks(world, books, true, open);
  assert.deepEqual(shown, []);
  books = noticeBooks(world, books, false, open);
  noticeBooks(world, books, false, open);
  assert.deepEqual(shown, ['worn_journal']);
  assert.equal(world.player.flags['opening'], 'begun');
  closeJournal(world);
  assert.ok(world.ground.some((ground: GroundItem): boolean => ground.find === 'blade'));
  const read: World = createWorld(content, { seed: 6, opening: true, save: saveOf(world) });
  until(read, (): boolean => read.wake === null);
  noticeBooks(read, knownBooks(read), false, open);
  assert.deepEqual(shown, ['worn_journal']);
});

void test('a character switched in after an interrupted pickup can open the journal after a refusal and find her crossbow', (): void => {
  const world: World = createWorld(content, { seed: 4, opening: true, hero: 'man', save: null });
  let books: Set<number> = knownBooks(world);
  takeJournal(world);
  books = noticeBooks(world, books, false, (): boolean => true);
  assert.equal(books.size, 1);
  closeJournal(world);
  const next: World = createWorld(content, { seed: 4, opening: true, hero: 'woman', save: null });
  takeJournal(next);
  adoptWorld(world, { seed: 7, opening: true, save: saveOf(next) });
  books = knownBooks(world);
  until(world, (): boolean => world.wake === null);
  books = noticeBooks(world, books, false, (): boolean => false);
  assert.equal(books.size, 0);
  books = noticeBooks(world, books, false, (): boolean => true);
  assert.equal(books.size, 1);
  closeJournal(world);
  assert.ok(world.ground.some((ground: GroundItem): boolean => ground.find === 'crossbow'));
});

void test('carrying the book alone does not replay the opening choice', (): void => {
  const world: World = createWorld(content, { seed: 4, opening: true, save: null });
  takeJournal(world);
  world.player.flags['opening'] = 'walked_on';
  assert.equal(knownBooks(world).size, 1);
  world.player.flags['opening'] = 'begun';
  delete world.player.flags['first_choice'];
  assert.equal(knownBooks(world).size, 1);
});
