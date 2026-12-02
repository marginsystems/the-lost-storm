import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PartyState } from './party-model.ts';
import { NO_PARTY } from './party-model.ts';
import type { PartyListing, PartyMember } from './party-protocol.ts';
import { dueFind, FINDER, placeText, selfRow, sizeText, summaryText } from './finder.ts';

function member(name: string, leader: boolean, you: boolean): PartyMember {
  return { name, leader, online: true, you, zone: null, level: null };
}

const LED: PartyState = { ...NO_PARTY, members: [member('Wren', true, true), member('Ash', false, false)] };
const FOLLOWING: PartyState = { ...NO_PARTY, members: [member('Wren', false, true), member('Ash', true, false)] };
const FULL: PartyState = { ...LED, members: [...LED.members, member('Bo', false, false), member('Kit', false, false)] };
function names(zone: string): string | null {
  return zone === 'ashen_caves_2' ? 'Ashen Caves' : null;
}

const ASH: PartyListing = { name: 'Ash Vale', level: 7, zone: 'ashen_caves_2', size: 2, since: 0 };

void test('the self row hides from a member who does not lead even while listed, then offers stop while listed, then list while there is room', (): void => {
  assert.equal(selfRow({ ...FOLLOWING, open: true }), 'none');
  assert.equal(selfRow(FOLLOWING), 'none');
  assert.equal(selfRow({ ...NO_PARTY, open: true }), 'stop');
  assert.equal(selfRow({ ...FULL, open: true }), 'stop');
  assert.equal(selfRow(NO_PARTY), 'list');
  assert.equal(selfRow(LED), 'list');
  assert.equal(selfRow(FULL), 'none');
});

void test('the list is asked for only while the box is open, at once and then once per refresh', (): void => {
  assert.equal(dueFind(false, null, 0), false);
  assert.equal(dueFind(true, null, 0), true);
  assert.equal(dueFind(true, 100, 100 + FINDER.refreshMs - 1), false);
  assert.equal(dueFind(true, 100, 100 + FINDER.refreshMs), true);
});

void test('a listing reads as its level and zone, its size out of four, and the summary counts the open parties', (): void => {
  assert.equal(placeText(ASH, names), 'Level 7 · Ashen Caves');
  assert.equal(placeText({ ...ASH, zone: 'unknown' }, names), 'Level 7');
  assert.equal(placeText({ ...ASH, level: null, zone: null }, names), '');
  assert.equal(sizeText(ASH), '2/4');
  assert.equal(summaryText([]), '');
  assert.equal(summaryText([ASH, ASH]), '2 open');
});
