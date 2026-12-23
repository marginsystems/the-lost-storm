import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReadingRow } from '../../sim/item-reading.ts';
import { deltaShown } from './item-tooltip.ts';

function armour(delta: number | null, deltaText: string | null): ReadingRow {
  return { stat: 'armour', op: 'add', text: '+9 Armour', delta, deltaText };
}

void test('a gain that only repeats the number beside it is left out, for a row and for the big number', (): void => {
  assert.equal(deltaShown(armour(9, '+9')), null);
  assert.equal(deltaShown(armour(4, '+4')), '+4');
  assert.equal(deltaShown(armour(null, null)), null);
});
