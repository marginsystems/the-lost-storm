import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { runTableProblems } from './parse-run-table.ts';
import { FORK_POWERS } from './run-table-types.ts';
import type { BannerPay } from './run-table-types.ts';
import type { Content } from './types.ts';

const content: Content = loadContent();
const SHIPPED: readonly BannerPay[] = content.runTable.banners ?? [];

function problemsOf(banners: readonly BannerPay[]): string[] {
  return runTableProblems({ ...content, runTable: { ...content.runTable, banners } });
}

void test('the shipped banners pass, and a pay for a power no fork offers does not', (): void => {
  assert.deepEqual(SHIPPED.map((banner: BannerPay): string => banner.power).toSorted(), [...FORK_POWERS].toSorted());
  assert.deepEqual(problemsOf(SHIPPED), []);
  assert.deepEqual(problemsOf([{ power: 'hulking', gold: 1, leaderItems: 0 }]), ['banner hulking pays for a power no fork offers']);
});

void test('the items of the deepest law and of every banner count together against the loot tickets', (): void => {
  const richer: BannerPay[] = SHIPPED.map((banner: BannerPay): BannerPay => ({ power: banner.power, gold: banner.gold, leaderItems: banner.leaderItems === 0 ? 0 : 4 }));
  const problems: string[] = problemsOf(richer);
  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? '', /^the laws and red banners together let one leader drop \d+ more items/);
});

void test('a banner that pays both items and gold, or nothing, is refused', (): void => {
  for (const banner of [{ power: 'swift', gold: 1, leaderItems: 1 }, { power: 'swift', gold: 0, leaderItems: 0 }]) {
    assert.deepEqual(problemsOf([banner]), ['banner swift must pay items or gold, not both']);
  }
});
