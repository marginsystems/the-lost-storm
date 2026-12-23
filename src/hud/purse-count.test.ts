import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeText, countedGold, PURSE_COUNT } from './purse-count.ts';

void test('gold runs from the old sum to the new one and stops exactly on it', (): void => {
  assert.equal(countedGold(12, 40, 0), 12);
  assert.equal(countedGold(12, 40, PURSE_COUNT.ms), 40);
  assert.equal(countedGold(12, 40, PURSE_COUNT.ms * 3), 40);
  let last: number = 40;
  for (let at: number = 0; at <= PURSE_COUNT.ms; at += 16) {
    const shown: number = countedGold(40, 12, at);
    assert.ok(shown <= last && shown >= 12, `${shown} after ${last}`);
    last = shown;
  }
});

void test('the change is told with its sign', (): void => {
  assert.equal(changeText(12), '+12');
  assert.equal(changeText(-120), '−120');
});
