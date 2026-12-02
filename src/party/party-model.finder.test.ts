import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PartyState } from './party-model.ts';
import { NO_PARTY, partyStep } from './party-model.ts';
import type { PartyListing, PartyMember } from './party-protocol.ts';

const ASH: PartyListing = { name: 'Ash Vale', level: 7, zone: null, size: 2, since: 0 };
const KIT: PartyListing = { name: 'Kit', level: null, zone: null, size: 1, since: 0 };
const WREN: PartyMember = { name: 'Wren', leader: true, online: true, you: true, zone: null, level: null };

void test('a found frame replaces the listings and a party state keeps them while it sets the own listing', (): void => {
  const found: PartyState = partyStep(NO_PARTY, { type: 'party_found', parties: [ASH, KIT] }).state;
  assert.deepEqual(found.found, [ASH, KIT]);
  const listed: PartyState = partyStep(found, { type: 'party_state', members: [], open: true }).state;
  assert.equal(listed.open, true);
  assert.deepEqual(listed.found, [ASH, KIT]);
  const joined: PartyState = partyStep(listed, { type: 'party_state', members: [WREN], open: false }).state;
  assert.equal(joined.open, false);
  assert.deepEqual(joined.found, [ASH, KIT]);
});

void test('joining a party drops the listing that party was found under, so the count never offers your own party', (): void => {
  const found: PartyState = partyStep(NO_PARTY, { type: 'party_found', parties: [ASH, KIT] }).state;
  const ash: PartyMember = { ...WREN, name: 'ash vale', you: false };
  const joined: PartyState = partyStep(found, { type: 'party_state', members: [ash, { ...WREN, leader: false }], open: false }).state;
  assert.deepEqual(joined.found, [KIT]);
  assert.deepEqual(partyStep(joined, { type: 'party_found', parties: [ASH, KIT] }).state.found, [KIT]);
});

void test('a join refused as closed or full drops that listing and says why, and other refusals leave the list', (): void => {
  const found: PartyState = partyStep(NO_PARTY, { type: 'party_found', parties: [ASH, KIT] }).state;
  const closed = partyStep(found, { type: 'party_refused', reason: 'closed', name: 'Ash Vale' });
  assert.deepEqual(closed.state.found, [KIT]);
  assert.equal(closed.note, 'That party is no longer open.');
  assert.deepEqual(partyStep(found, { type: 'party_refused', reason: 'full', name: 'Kit' }).state.found, [ASH]);
  assert.equal(partyStep(found, { type: 'party_refused', reason: 'ignored', name: 'Kit' }).state, found);
  assert.equal(partyStep(found, { type: 'party_refused', reason: 'closed', name: null }).state, found);
  const alike: PartyState = partyStep(NO_PARTY, { type: 'party_found', parties: [ASH, { ...ASH, name: 'ashvale' }] }).state;
  assert.deepEqual(partyStep(alike, { type: 'party_refused', reason: 'closed', name: 'ashvale' }).state.found, [ASH]);
});
