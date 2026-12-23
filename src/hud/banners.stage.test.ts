import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BannerRequest } from './banners.ts';
import { bannerHoldMs, nextBanner } from './banners.ts';

const ZONE: BannerRequest = { title: 'The Hall of Time', subtitle: null, tone: 'zone' };
const WAYPOINT: BannerRequest = { title: 'Waypoint', subtitle: 'Travel from your map', tone: 'checkpoint' };
const SKILL: BannerRequest = { title: 'Dodge Roll', subtitle: 'New skill', tone: 'quest' };
const BOSS: BannerRequest = { title: 'The Reeve defeated', subtitle: null, tone: 'boss' };

void test('no banner starts while a loading cover hides the world', (): void => {
  assert.equal(nextBanner([ZONE, WAYPOINT], { shown: false, calm: true }), -1);
  assert.equal(nextBanner([ZONE, WAYPOINT], { shown: true, calm: true }), 0);
});

void test('a waypoint, a checkpoint and a new skill wait for the fight to end, and the rest pass them', (): void => {
  const fight = { shown: true, calm: false } as const;
  assert.equal(nextBanner([WAYPOINT, SKILL], fight), -1);
  assert.equal(nextBanner([WAYPOINT, SKILL, BOSS], fight), 2);
  assert.equal(nextBanner([WAYPOINT, ZONE], fight), 1);
  assert.equal(nextBanner([], fight), -1);
});

void test('the name of a place stays longer than a waypoint, whatever waits behind it', (): void => {
  assert.ok(bannerHoldMs('zone', 0) > bannerHoldMs('checkpoint', 0));
  assert.equal(bannerHoldMs('zone', 2), bannerHoldMs('zone', 0));
});
