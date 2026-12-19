import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content } from '../../test/backend-support.ts';
import { ranges, rollSpot } from './rolls.ts';
import type { RollRange } from './rolls.ts';

void test('a roll is placed inside its range, at its top, or outside it', (): void => {
  const rarity = content.rarities.find((entry): boolean => entry.affixMax > 0);
  assert.ok(rarity !== undefined);
  const range: RollRange | undefined = ranges(content, 'weapon', rarity, 20).find((entry: RollRange): boolean => entry.high > entry.low);
  assert.ok(range !== undefined);
  assert.deepEqual(rollSpot(range, range.low), { kind: 'inside', at: 0 });
  assert.deepEqual(rollSpot(range, range.high), { kind: 'max' });
  assert.deepEqual(rollSpot(range, range.high + 1), { kind: 'outside' });
  assert.deepEqual(rollSpot(range, range.low - 1), { kind: 'outside' });
  assert.deepEqual(rollSpot({ ...range, low: 5, high: 5 }, 5), { kind: 'max' });
  assert.deepEqual(rollSpot(undefined, 5), { kind: 'outside' });
});
