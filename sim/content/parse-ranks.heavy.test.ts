import assert from 'node:assert/strict';
import { test } from 'node:test';
import raw from '../../data/pack-ranks.json' with { type: 'json' };
import { packRanks } from './parse-ranks.ts';
import type { RankModChoice } from './rank-types.ts';

function withHeavy(heavy: unknown): RankModChoice | undefined {
  return packRanks({ ...raw, pool: [{ mod: 'hulking', weight: 3, heavy }] }, 'pack-ranks').pool[0];
}

void test('a modifier may name the life from which a monster is too heavy for it, and the level that lifts the rule', (): void => {
  assert.deepEqual(withHeavy({ life: 200, from: 14 })?.heavy, { life: 200, from: 14 });
  assert.equal(withHeavy(undefined)?.heavy, null);
});

void test('a rule for heavy monsters without a life or a whole level is refused', (): void => {
  assert.throws((): unknown => withHeavy({ from: 14 }), /life/);
  assert.throws((): unknown => withHeavy({ life: 0, from: 14 }), /life/);
  assert.throws((): unknown => withHeavy({ life: 200, from: 1.5 }), /from/);
});
