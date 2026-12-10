import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOST } from './host.ts';
import { HOST as FRAMED } from './host-framed.ts';
import { HOST as PLAYGAMA } from './host-playgama.ts';
import { startsInPlay } from './quick-start.ts';

void test('a new player goes from the title straight into play on the site and on every portal', (): void => {
  assert.equal(startsInPlay(HOST, false), true);
  assert.equal(startsInPlay(FRAMED, false), true);
  assert.equal(startsInPlay(PLAYGAMA, false), true);
});

void test('a player who has entered before still sees the character sheet', (): void => {
  assert.equal(startsInPlay(HOST, true), false);
  assert.equal(startsInPlay(FRAMED, true), false);
  assert.equal(startsInPlay(PLAYGAMA, true), false);
});
