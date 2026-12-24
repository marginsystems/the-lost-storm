import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { PackRankDef } from '../../sim/content/rank-types.ts';
import type { BannerPay, DepthLaw } from '../../sim/content/run-table-types.ts';
import type { Content } from '../../sim/content/types.ts';
import { MINTER } from './minter.ts';

const content: Content = loadContent();

void test('new loot tickets are asked for before the richest leader of a Descent could use up the last ones', (): void => {
  const own: number = Math.max(...content.packRanks.ranks.map((rank: PackRankDef): number => rank.leader?.items ?? 0));
  const law: number = Math.max(...(content.runTable.laws ?? []).map((entry: DepthLaw): number => entry.leaderItems));
  const banners: number = (content.runTable.banners ?? []).reduce((total: number, banner: BannerPay): number => total + banner.leaderItems, 0);
  assert.ok(own + law + banners + 1 < MINTER.lowTickets, `${own} + ${law} + ${banners}`);
});
