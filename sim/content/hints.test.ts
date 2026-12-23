import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { HintsDef } from './hints.ts';
import { DEVICE_WORDS, hintProblems, loadHints, parseHints } from './hints.ts';
import { ContentError } from './read.ts';

void test('the shipped hints load against the shipped content', (): void => {
  const defs: HintsDef = loadHints(loadContent());
  assert.ok(defs.hints.length >= 10);
});

void test('an unknown key or slot is a problem', (): void => {
  const defs: HintsDef = parseHints({
    hints: [
      { id: 'a', trigger: { type: 'game_started' }, text: 'Use it', input: { type: 'press', key: 'nothing' }, done: { type: 'skills_used', slots: [7] }, after: [], forNewPlayers: true, lapses: false },
      { id: 'b', trigger: { type: 'game_started' }, text: 'Use it', input: { type: 'hold', key: 'slot_9' }, done: { type: 'alive' }, after: [], forNewPlayers: true, lapses: false },
    ],
  });
  assert.equal(hintProblems(defs, loadContent()).length, 3);
});

function filled(slot: number): HintsDef {
  return parseHints({ hints: [{ id: 'a', trigger: { type: 'slot_filled', slot }, text: 'Cast it', input: { type: 'press', key: 'slot_2' }, done: { type: 'skills_used', slots: [0] }, after: [], forNewPlayers: true, lapses: false }] });
}

void test('a filled-slot hint must name a slot on the bar', (): void => {
  const content = loadContent();
  const total = content.player.skillBar.length;
  assert.deepEqual(hintProblems(filled(total - 1), content), []);
  for (const slot of [-1, 1.5, total]) assert.deepEqual(hintProblems(filled(slot), content), [`a: skill slot ${slot} does not exist`]);
});

void test('a hint may only come after an earlier one', (): void => {
  assert.throws(
    (): HintsDef => parseHints({ hints: [{ id: 'a', trigger: { type: 'game_started' }, text: 'x', input: { type: 'none' }, done: { type: 'alive' }, after: ['b'], forNewPlayers: true, lapses: false }] }),
    ContentError,
  );
});

void test('the words of a hint never name a device action, because the drawn input shows it', (): void => {
  for (const hint of loadHints(loadContent()).hints) assert.ok(!DEVICE_WORDS.test(hint.text), `${hint.id}: ${hint.text}`);
  for (const text of ['Click a monster', 'Press it to roll', 'Tap the chest', 'Drag to walk']) {
    const defs: HintsDef = parseHints({ hints: [{ id: 'a', trigger: { type: 'game_started' }, text, input: { type: 'point' }, done: { type: 'alive' }, after: [], forNewPlayers: true, lapses: false }] });
    assert.equal(hintProblems(defs, loadContent()).length, 1, text);
  }
});

void test('the device word check catches every form of click, press, tap, mouse and key', (): void => {
  for (const wording of ['Clicking the item picks it up', 'Pressing it opens the map', 'Use the keys to move', 'Two mice', 'Clicked', 'Tapped', 'Dragging']) assert.ok(DEVICE_WORDS.test(wording), wording);
  for (const wording of ['Walk where you point', 'A monkey', 'A tapestry']) assert.ok(!DEVICE_WORDS.test(wording), wording);
});

void test('a hint is a few words, so it is read in one look', (): void => {
  for (const hint of loadHints(loadContent()).hints) assert.ok(hint.text.split(' ').length <= 9, hint.text);
});
