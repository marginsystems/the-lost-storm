import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BannerRequest } from './banners.ts';
import { stillNews } from './banners.ts';

const WAYPOINT: BannerRequest = { title: 'Waypoint', subtitle: 'Travel from your map', tone: 'checkpoint', expires: 5000 };
const SKILL: BannerRequest = { title: 'Dodge Roll', subtitle: 'New skill', tone: 'quest' };

void test('a waypoint notice held back by a fight is dropped once it is old news', (): void => {
  assert.equal(stillNews(WAYPOINT, 4999), true);
  assert.equal(stillNews(WAYPOINT, 5000), false);
});

void test('a new skill waits for a quiet moment however long the fight lasts', (): void => {
  assert.equal(stillNews(SKILL, 600000), true);
});
