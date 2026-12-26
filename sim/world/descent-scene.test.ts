import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setting } from './descent-scene.ts';

function pairOf(id: string): readonly string[] {
  return [setting(id, false).id, setting(id, true).id];
}

void test('the zone a Descent starts from picks its two scenes', (): void => {
  assert.deepEqual(pairOf('under_hall_2'), ['hourfall_cloister', 'hourfall_quarry']);
  assert.deepEqual(pairOf('storm_rim'), ['quarry', 'foundry']);
  assert.deepEqual(pairOf('still_reach_3'), ['reach_copse', 'reach_quay']);
  assert.deepEqual(pairOf('open_crossing'), ['copse', 'quay']);
  assert.deepEqual(pairOf('lampbreak_road'), ['market', 'copse']);
  assert.deepEqual(pairOf('dam_of_hours'), ['foundry', 'quay']);
  assert.deepEqual(pairOf('the_landing'), ['market', 'cloister']);
  assert.deepEqual(pairOf('dam_of_hours_2'), ['market', 'cloister']);
});
