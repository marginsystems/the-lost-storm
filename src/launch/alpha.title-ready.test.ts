import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterCount, COUNTED_EVENTS, EMPTY_STATE, noteEvent, outcomeOf } from './alpha.ts';
import type { LaunchState } from './alpha.ts';

void test('the title being usable is counted between opening the game and pressing Enter', (): void => {
  assert.deepEqual(COUNTED_EVENTS.slice(0, 3), ['opened_game', 'title_ready', 'pressed_enter']);
});

void test('a server that does not know the title count drops it once and keeps counting the rest', (): void => {
  const noted: LaunchState = noteEvent(noteEvent(EMPTY_STATE, 'title_ready'), 'pressed_enter');
  const refused: LaunchState = afterCount(noted, 'title_ready', outcomeOf(400));
  assert.deepEqual(refused.pending, ['pressed_enter']);
  assert.equal(noteEvent(refused, 'title_ready'), refused);
  assert.deepEqual(afterCount(refused, 'pressed_enter', outcomeOf(200)).pending, []);
});
