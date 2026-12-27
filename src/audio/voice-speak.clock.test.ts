import assert from 'node:assert/strict';
import { test } from 'node:test';
import { playoutTime } from './voice-speak.ts';

void test('portrait time compensates for the output queue without racing the audio graph', (): void => {
  const clock = { currentTime: 10, getOutputTimestamp: (): AudioTimestamp => ({ contextTime: 9.91, performanceTime: 3000 }) };
  assert.equal(playoutTime(clock, 3010), 9.92);
  assert.equal(playoutTime(clock, 3200), 10);
  assert.equal(playoutTime(clock, 2000), 10);
  assert.equal(playoutTime({ currentTime: 8 }, 400), 8);
  assert.equal(playoutTime({ currentTime: 6, getOutputTimestamp: (): AudioTimestamp => ({ contextTime: 0, performanceTime: 0 }) }, 120), 6);
});
