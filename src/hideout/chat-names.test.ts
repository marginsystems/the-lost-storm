import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nameRoute, splitAtName } from './chat-names.ts';

void test('another player’s name opens the player menu, as a speaker or as the one spoken to', (): void => {
  assert.equal(nameRoute('Wren', false, 'Ada'), 'player_menu');
  assert.equal(nameRoute('Wren', false, null), 'player_menu');
});

void test('the reader’s own name opens their own profile, from a line of theirs or when someone speaks to them', (): void => {
  assert.equal(nameRoute('Ada', true, null), 'own_profile');
  assert.equal(nameRoute('ada', false, 'Ada'), 'own_profile');
});

void test('a system line is split around the player it names, and left whole when it names nobody', (): void => {
  assert.deepEqual(splitAtName('Ada defeated Your First Self.', 'Ada'), { before: '', name: 'Ada', after: ' defeated Your First Self.' });
  assert.deepEqual(splitAtName('Well fought, Ada.', 'Ada'), { before: 'Well fought, ', name: 'Ada', after: '.' });
  assert.equal(splitAtName('The rain is late.', undefined), null);
  assert.equal(splitAtName('The rain is late.', 'Ada'), null);
  assert.equal(splitAtName('The rain is late.', ''), null);
});

void test('a name inside another word is passed over for the whole name', (): void => {
  assert.deepEqual(splitAtName('Bobby was defeated by Bo.', 'Bo'), { before: 'Bobby was defeated by ', name: 'Bo', after: '.' });
  assert.equal(splitAtName('Joanna has entered.', 'anna'), null);
  assert.equal(splitAtName('Zoë1 has entered.', 'Zoë'), null);
});
