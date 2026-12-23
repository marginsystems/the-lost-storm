import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quietAfter } from './arrival-quiet.ts';

void test('quiet lasts for the whole move and a moment past its end, and never starts without one', (): void => {
  const state: { moving: boolean; at: number } = { moving: false, at: 0 };
  const quiet: () => boolean = quietAfter((): boolean => state.moving, 2000, (): number => state.at);
  assert.equal(quiet(), false);
  state.moving = true;
  state.at = 5000;
  assert.equal(quiet(), true);
  state.moving = false;
  state.at = 6999;
  assert.equal(quiet(), true);
  state.at = 7000;
  assert.equal(quiet(), false);
});
