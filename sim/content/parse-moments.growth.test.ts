import assert from 'node:assert/strict';
import { test } from 'node:test';
import hall from '../../data/zones/hall_of_time.json' with { type: 'json' };
import moments from '../../data/moments.json' with { type: 'json' };
import { must } from '../../test/support.ts';
import { momentField, momentLibrary } from './parse-moments.ts';
import { ContentError } from './read.ts';

const FIELD = hall.moments;
const FIRST = moments.moments.find((moment): boolean => moment.id === 'first_fire');

function raised(raisesTo: unknown): number | undefined {
  const first = must(FIRST, 'the first storm fight');
  const library = momentLibrary({ ...moments, moments: [{ ...first, reward: { ...first.reward, raisesTo } }] }, 'moments');
  return library.defs.get(first.id)?.reward.raisesTo;
}

void test('a storm table entry may wait for a condition, and one that does not carries none', (): void => {
  const table = momentField({ ...FIELD, table: [{ moment: 'campfire', weight: 3 }, { moment: 'duel', weight: 2, when: [{ type: 'level', atLeast: 5 }] }] }, 'moments')?.table;
  assert.deepEqual(table, [{ moment: 'campfire', weight: 3 }, { moment: 'duel', weight: 2, when: [{ type: 'level', atLeast: 5, not: false }] }]);
});

void test('a reward may raise the hero to a level, which is a whole number of at least two', (): void => {
  assert.equal(raised(3), 3);
  assert.equal(raised(undefined), undefined);
  assert.throws((): unknown => raised(1), ContentError);
  assert.throws((): unknown => raised(2.5), ContentError);
});
