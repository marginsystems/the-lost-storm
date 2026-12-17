import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RepeatSoften } from '../../sim/content/audio.ts';
import type { RepeatSoftener, RepeatState } from './variation.ts';
import { createRepeatSoftener, repeatScale, startOffset, VARIATION } from './variation.ts';

const RULE: RepeatSoften = { within: 3, gain: 0.8, floor: 0.6 };

void test('a cue with no repeat rule always plays at full level', (): void => {
  let state: RepeatState | undefined;
  for (let play: number = 0; play < 6; play += 1) {
    state = repeatScale(state, play * 0.1, null);
    assert.equal(state.scale, 1);
  }
});

void test('quick repeats step down to the floor and a pause brings the level back', (): void => {
  const first: RepeatState = repeatScale(undefined, 10, RULE);
  assert.equal(first.scale, 1);
  const second: RepeatState = repeatScale(first, 11.8, RULE);
  assert.equal(second.scale, 0.8);
  let state: RepeatState = second;
  for (let play: number = 0; play < 10; play += 1) state = repeatScale(state, state.at + 1.8, RULE);
  assert.equal(state.scale, RULE.floor);
  const rested: RepeatState = repeatScale(state, state.at + RULE.within, RULE);
  assert.equal(rested.scale, 1);
});

void test('a start offset stays inside the asked limit and a quarter of the take', (): void => {
  assert.equal(startOffset((): number => 0.9, 0, 1), 0);
  assert.equal(startOffset((): number => 0.9, 0.03, 0), 0);
  assert.equal(startOffset((): number => 0.5, 0.04, 1), 0.02);
  const short: number = 0.08;
  assert.ok(Math.abs(startOffset((): number => 0.999, 0.25, short) - short * VARIATION.offsetShareMax * 0.999) < 1e-9);
});

void test('the softener keeps each sound apart, so one repeating never lowers another', (): void => {
  const softener: RepeatSoftener = createRepeatSoftener();
  assert.equal(softener.scale('cry', 1, RULE), 1);
  assert.equal(softener.scale('cry', 2, RULE), RULE.gain);
  assert.equal(softener.scale('wings', 2.1, RULE), 1);
  assert.equal(softener.scale('cry', 2 + RULE.within, RULE), 1);
});
