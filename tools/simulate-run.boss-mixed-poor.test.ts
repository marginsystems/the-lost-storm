import { test } from 'node:test';
import { assertPoorPlayLoses } from '../test/boss-support.ts';

void test('at the gate\'s level the mixed hero wins clearly less often with poor play than with average play over twenty-four seeds', (): void => {
  assertPoorPlayLoses('mixed');
});
