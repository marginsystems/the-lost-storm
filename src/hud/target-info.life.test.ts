import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lifePercent, targetLifeReadout } from './target-info.ts';

void test('only a fallen target reads zero and only full life reads one hundred', (): void => {
  assert.equal(lifePercent(0, 1500), 0);
  assert.equal(lifePercent(-2, 1500), 0);
  assert.equal(lifePercent(0.01, 1500), 1);
  assert.equal(lifePercent(1499, 1500), 99);
  assert.equal(lifePercent(1500, 1500), 100);
  assert.equal(lifePercent(1600, 1500), 100);
  assert.equal(lifePercent(10, 0), 0);
});

void test('the same readout rounds the life of a common enemy and a high-life boss', (): void => {
  assert.equal(lifePercent(2, 3), 67);
  assert.equal(lifePercent(1, 3), 33);
  assert.equal(lifePercent(83000, 200000), 42);
});

void test('a regenerating target never looks full or dead in the open card before it is', (): void => {
  assert.equal(targetLifeReadout(99.2, 100), '99 / 100');
  assert.equal(targetLifeReadout(0.1, 100), '1 / 100');
  assert.equal(targetLifeReadout(100, 100), '100 / 100');
  assert.equal(targetLifeReadout(-1, 100), '0 / 100');
  assert.equal(targetLifeReadout(83000, 200000), '83000 / 200000');
});
