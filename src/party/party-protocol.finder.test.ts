import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Fields } from '../../sim/content/read.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { PartyFrame } from './party-protocol.ts';
import { PARTY_LIMITS, partyFindFrame, partyJoinFrame, partyOpenFrame, readPartyFrame } from './party-protocol.ts';

const ASH: Readonly<Record<string, unknown>> = { name: 'Ash', level: 7, zone: 'ashen_caves_2', size: 2, since: '2026-12-02T03:00:00.000Z' };

function read(source: Fields): PartyFrame | null {
  return readPartyFrame(source, (): ChatLine | null => null);
}

void test('a party state says whether the own listing is up, and a server that does not send it reads as not listed', (): void => {
  assert.deepEqual(read({ type: 'party_state', members: [], open: true }), { type: 'party_state', members: [], open: true });
  assert.deepEqual(read({ type: 'party_state', members: [] }), { type: 'party_state', members: [], open: false });
});

void test('found parties are read listing by listing, up to the cap, and one bad listing drops the frame', (): void => {
  assert.deepEqual(read({ type: 'party_found', parties: [ASH, { ...ASH, name: 'Kit', level: null, zone: null, size: 1 }] }), {
    type: 'party_found',
    parties: [
      { name: 'Ash', level: 7, zone: 'ashen_caves_2', size: 2, since: Date.parse('2026-12-02T03:00:00.000Z') },
      { name: 'Kit', level: null, zone: null, size: 1, since: Date.parse('2026-12-02T03:00:00.000Z') },
    ],
  });
  assert.deepEqual(read({ type: 'party_found', parties: [] }), { type: 'party_found', parties: [] });
  for (const bad of [{ ...ASH, name: '' }, { ...ASH, size: 0 }, { ...ASH, size: PARTY_LIMITS.size + 1 }, { ...ASH, level: 0 }, { ...ASH, since: 'soon' }, 'Ash']) {
    assert.equal(read({ type: 'party_found', parties: [ASH, bad] }), null);
  }
  assert.equal(read({ type: 'party_found', parties: Array.from({ length: PARTY_LIMITS.found + 1 }, (): unknown => ASH) }), null);
  assert.equal(read({ type: 'party_found' }), null);
});

void test('a join refused as closed is read with the name, and the finder frames are written for the server', (): void => {
  assert.deepEqual(read({ type: 'party_refused', reason: 'closed', name: 'Ash' }), { type: 'party_refused', reason: 'closed', name: 'Ash' });
  assert.equal(partyOpenFrame(true), '{"type":"party_open","open":true}');
  assert.equal(partyFindFrame(), '{"type":"party_find"}');
  assert.equal(partyJoinFrame('Ash'), '{"type":"party_join","name":"Ash"}');
});
