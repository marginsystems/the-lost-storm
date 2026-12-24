import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatLine } from '../backend/live-protocol.ts';
import { readPartyFrame } from './party-protocol.ts';

const NO_LINE = (): ChatLine | null => null;
const OFFER = { type: 'party_offer', name: 'Bo Reed', level: 7, expiresAt: '2026-12-25T10:00:00.000Z' } as const;

void test('a group offer carries a name, a level and when it ends', (): void => {
  assert.deepEqual(readPartyFrame(OFFER, NO_LINE), { type: 'party_offer', name: 'Bo Reed', level: 7, expiresAt: Date.UTC(2026, 11, 25, 10) });
});

void test('an offer with a missing or impossible field is not read', (): void => {
  for (const wrong of [{ name: '' }, { name: 5 }, { level: 0 }, { level: null }, { level: 2.5 }, { expiresAt: 'soon' }, { expiresAt: 12 }]) assert.equal(readPartyFrame({ ...OFFER, ...wrong }, NO_LINE), null);
});
