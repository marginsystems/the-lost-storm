import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import type { BladeFrame, BladePath } from './blade-path.ts';
import { BLADE_PATH, bladePath, headAt, sampleTimes, strikeOf } from './blade-path.ts';

const TURN = { slow: 0.4, fast: 30, from: 0.3, to: 0.4, reach: 2, hilt: 0.5, step: 0.01, end: 0.8 } as const;

function swung(fast: number): BladeFrame[] {
  const frames: BladeFrame[] = [];
  let angle: number = 0;
  for (let time: number = 0; time <= TURN.end; time += TURN.step) {
    frames.push({ time, tip: { x: Math.sin(angle) * TURN.reach, y: 1, z: Math.cos(angle) * TURN.reach }, hilt: { x: Math.sin(angle) * TURN.hilt, y: 1, z: Math.cos(angle) * TURN.hilt } });
    angle += TURN.step * (time >= TURN.from && time < TURN.to ? fast : TURN.slow);
  }
  return frames;
}

void test('only the fast part of a swing is drawn, not the wind-up or the follow-through', (): void => {
  const strike: readonly BladeFrame[] = strikeOf(swung(TURN.fast));
  const first: BladeFrame = must(strike[0], 'first frame');
  const last: BladeFrame = must(strike[strike.length - 1], 'last frame');
  assert.ok(Math.abs(first.time - TURN.from) <= TURN.step * 2, `starts at ${first.time}`);
  assert.ok(Math.abs(last.time - TURN.to) <= TURN.step * 2, `ends at ${last.time}`);
});

void test('a path is spaced evenly along the blade tip, so its light has no thin or crowded part', (): void => {
  const path: BladePath = must(bladePath(swung(TURN.fast)), 'path');
  assert.equal(path.frames.length, BLADE_PATH.segments + 1);
  const steps: number[] = path.frames.slice(1).map((frame: BladeFrame, index: number): number => {
    const before: BladeFrame = must(path.frames[index], 'frame');
    return Math.hypot(frame.tip.x - before.tip.x, frame.tip.y - before.tip.y, frame.tip.z - before.tip.z);
  });
  assert.ok(Math.max(...steps) < Math.min(...steps) * 1.25, `${Math.min(...steps)} to ${Math.max(...steps)}`);
});

void test('a pose that barely moves the weapon draws no trail', (): void => {
  assert.equal(bladePath(swung(TURN.slow)), null);
  assert.equal(bladePath([]), null);
});

void test('the head runs from nothing to the whole path as the clip plays through the strike', (): void => {
  const path: BladePath = must(bladePath(swung(TURN.fast)), 'path');
  assert.equal(headAt(path, path.from - 0.1), 0);
  assert.equal(headAt(path, path.to + 0.1), 1);
  let before: number = 0;
  for (let share: number = 0.05; share < 1; share += 0.05) {
    const head: number = headAt(path, path.from + (path.to - path.from) * share);
    assert.ok(head > before && head < 1, `head ${head} at ${share}`);
    before = head;
  }
});

void test('the samples stay inside the clip and cover the impact', (): void => {
  const times: number[] = sampleTimes(0.9, 0.1);
  assert.equal(times[0], 0);
  assert.ok(must(times[times.length - 1], 'last') <= 0.9);
  assert.ok(times.some((time: number): boolean => Math.abs(time - 0.1) < 0.02));
});
