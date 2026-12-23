import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PHONE } from './phone-layout.ts';

const GOLD_ON_SCREEN: number = 13;

void test('a phone glass is a whole number of pixels, so its metal rim stays sharp', (): void => {
  assert.equal(PHONE.globeNatural * PHONE.globeZoom, 56);
});

void test('gold a player can read fits between the second glass and the next row', (): void => {
  assert.ok(PHONE.goldNatural * PHONE.globeZoom + PHONE.gap >= GOLD_ON_SCREEN);
});
