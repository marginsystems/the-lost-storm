import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALLBACK_SUPPORTER_PACKS, OFFLINE_PACKS_PAYLOAD } from '../backend/supporter-api.ts';
import type { SupporterOrderView, SupporterPacksPayload } from '../backend/supporter-api.ts';
import { packAction, packActionLabel, receipts, unpaidLine, wallLine } from './pack-action.ts';
import type { PackShop } from './pack-action.ts';

const LIVE: SupporterPacksPayload = { enabled: true, testMode: false, supporterCount: 1, packs: FALLBACK_SUPPORTER_PACKS, live: true };
const ORDER: SupporterOrderView = { id: 'o1', packId: 'wayfarer', status: 'paid', amountCents: 500, currency: 'usd', createdAt: '2026-12-23T00:00:00Z', paidAt: null };
const order = (status: SupporterOrderView['status']): SupporterOrderView => ({ ...ORDER, status });
const OPEN: PackShop = { loaded: true, packs: LIVE, supporter: { kind: 'guest' }, busyWith: null };

void test('a pack reads the same while it loads, for a guest and for a signed-in player, so nothing swaps on arrival', (): void => {
  const loading: PackShop = { ...OPEN, loaded: false, packs: OFFLINE_PACKS_PAYLOAD };
  assert.equal(packAction(loading, 'wayfarer'), 'loading');
  assert.equal(packAction({ ...OPEN, supporter: { kind: 'unread' } }, 'wayfarer'), 'loading');
  assert.equal(packAction(OPEN, 'wayfarer'), 'open');
  assert.equal(packActionLabel('loading', 'Wayfarer'), packActionLabel('open', 'Wayfarer'));
});

void test('a supporter owns their pack and every pack under it, and can still buy the ones above', (): void => {
  const shop: PackShop = { ...OPEN, supporter: { kind: 'known', highestTier: 'stormkeeper', canCheckout: true } };
  assert.equal(packAction(shop, 'wayfarer'), 'owned');
  assert.equal(packAction(shop, 'stormkeeper'), 'owned');
  assert.equal(packAction(shop, 'warden'), 'open');
});

void test('an owned pack stays owned when the shop is closed or out of reach', (): void => {
  const supporter: PackShop['supporter'] = { kind: 'known', highestTier: 'wayfarer', canCheckout: true };
  assert.equal(packAction({ ...OPEN, packs: OFFLINE_PACKS_PAYLOAD, supporter }, 'wayfarer'), 'owned');
  assert.equal(packAction({ ...OPEN, packs: { ...LIVE, enabled: false }, supporter }, 'warden'), 'soon');
});

void test('a refunded player can buy again', (): void => {
  assert.equal(packAction({ ...OPEN, supporter: { kind: 'known', highestTier: null, canCheckout: true } }, 'wayfarer'), 'open');
});

void test('only the pack being bought says so, and the others wait', (): void => {
  const shop: PackShop = { ...OPEN, supporter: { kind: 'known', highestTier: null, canCheckout: true }, busyWith: 'warden' };
  assert.equal(packAction(shop, 'warden'), 'busy');
  assert.equal(packAction(shop, 'wayfarer'), 'waiting');
});

void test('a closed, unreachable or test-mode shop never offers a sale', (): void => {
  assert.equal(packAction({ ...OPEN, packs: OFFLINE_PACKS_PAYLOAD }, 'wayfarer'), 'unreachable');
  assert.equal(packAction({ ...OPEN, packs: { ...LIVE, enabled: false } }, 'wayfarer'), 'soon');
  assert.equal(packAction({ ...OPEN, supporter: { kind: 'known', highestTier: null, canCheckout: false } }, 'wayfarer'), 'restricted');
  assert.equal(packAction({ ...OPEN, packs: { ...LIVE, testMode: true }, supporter: { kind: 'unknown' } }, 'wayfarer'), 'restricted');
  assert.equal(packAction({ ...OPEN, supporter: { kind: 'unknown' } }, 'wayfarer'), 'open');
});

void test('only money that moved is a receipt, never an abandoned checkout', (): void => {
  assert.deepEqual(receipts([order('pending'), order('paid'), order('expired'), order('failed'), order('refunded')]).map((entry: SupporterOrderView): string => entry.status), ['paid', 'refunded']);
  assert.match(unpaidLine('pending'), /turns on by itself/);
  assert.equal(unpaidLine('expired'), 'This payment did not go through.');
});

void test('the wall counts one player and many players in plain words', (): void => {
  assert.equal(wallLine(1, 1), '1 player has backed the game.');
  assert.equal(wallLine(1240, 3), '1,240 players have backed the game.');
  assert.match(wallLine(2, 0), /None of them has put a name here yet\./);
  assert.match(wallLine(0, 0), /^Nobody has backed the game yet\./);
});
