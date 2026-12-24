import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RankModChoice } from '../../../sim/content/rank-types.ts';
import type { GuideData } from '../data.ts';
import { guideData } from '../data.ts';
import { combatPage } from './combat.ts';

void test('the guide names the level a trait begins at, and the later one for the heaviest monsters', (): void => {
  const data: GuideData = guideData();
  const page: string = combatPage(data).body;
  for (const choice of data.content.packRanks.pool) {
    const prefix: string = data.content.monsterMods.get(choice.mod)?.prefix ?? choice.mod;
    const line: string = page.split('<li>').find((each: string): boolean => each.startsWith(`<b>${prefix}</b>`)) ?? '';
    assert.equal(line.includes(`(from level ${choice.from}`), choice.from > 1, `${prefix}: ${line}`);
    const heavy: RankModChoice['heavy'] = choice.heavy ?? null;
    assert.equal(line.includes('heaviest monsters'), heavy !== null, `${prefix}: ${line}`);
    if (heavy !== null) assert.ok(line.includes(`on the heaviest monsters from level ${heavy.from}`), line);
  }
});
