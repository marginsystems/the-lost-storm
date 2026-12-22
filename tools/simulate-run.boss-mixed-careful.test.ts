import { test } from 'node:test';
import { assertCarefulWins } from '../test/boss-support.ts';

void test('at the gate\'s level the mixed hero wins all but at most one boss fight with careful play over twelve seeds, and its fights last half a minute to two minutes at the median and reach the end card', (): void => {
  assertCarefulWins('mixed');
});
