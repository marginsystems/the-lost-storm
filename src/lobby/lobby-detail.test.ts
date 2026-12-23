import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESETS } from '../settings/settings.ts';
import type { LobbyDetail } from './lobby-detail.ts';
import { lobbyDetail } from './lobby-detail.ts';

void test('the lobby is drawn in full on high, and costs less on every step down', (): void => {
  const high: LobbyDetail = lobbyDetail(PRESETS.high);
  const medium: LobbyDetail = lobbyDetail(PRESETS.medium);
  const low: LobbyDetail = lobbyDetail(PRESETS.low);
  assert.deepEqual(high, { bloom: true, bothClouds: true, samples: 4, sky: 1 });
  assert.ok(medium.sky < high.sky && low.sky < medium.sky);
  assert.equal(low.bloom, false);
  assert.equal(low.bothClouds, false);
  assert.ok(low.samples < medium.samples);
  assert.ok(low.samples >= 2, 'the edge of the hero stays smooth even on low');
});

void test('a player who turned the bloom off gets a lobby without it, whatever their preset', (): void => {
  assert.equal(lobbyDetail({ ...PRESETS.high, bloom: false }).bloom, false);
  assert.equal(lobbyDetail({ ...PRESETS.low, bloom: true }).bloom, true);
});
