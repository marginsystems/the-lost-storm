import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BannerRequest } from './banners.ts';
import { bannerHoldMs, outdated } from './banners.ts';
import { readEnough } from './notice-hold.ts';

const SHORE: BannerRequest = { title: 'The Between', subtitle: null, tone: 'zone' };
const HALL: BannerRequest = { title: 'The Hall of Time', subtitle: null, tone: 'zone' };
const STAFF: BannerRequest = { title: 'A staff was laid in your bag', subtitle: 'Driftwood Staff', tone: 'checkpoint' };

void test('the name of a place still waiting behind a panel is dropped once the hero has moved on', (): void => {
  assert.equal(outdated(SHORE, HALL), true);
  assert.equal(outdated(STAFF, HALL), false);
  assert.equal(outdated(SHORE, STAFF), false);
});

void test('an announcement that ran its whole time is never shown a second time', (): void => {
  for (const tone of ['checkpoint', 'quest', 'zone', 'act', 'boss'] as const) assert.equal(readEnough(bannerHoldMs(tone, 0)), true, tone);
});
