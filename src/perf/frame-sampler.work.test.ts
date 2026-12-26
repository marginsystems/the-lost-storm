import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PerfWindowBody } from '../backend/api.ts';
import type { FrameSampler } from './frame-sampler.ts';
import { createFrameSampler } from './frame-sampler.ts';

const FRAME: number = 20;

interface Run {
  readonly windows: PerfWindowBody[];
  readonly sampler: FrameSampler;
}

function start(): Run {
  const windows: PerfWindowBody[] = [];
  return { windows, sampler: createFrameSampler((window: PerfWindowBody): void => void windows.push(window)) };
}

function measured({ workMs, gpuMs, queued }: PerfWindowBody): readonly (number | null)[] {
  return [workMs, gpuMs, queued];
}

function frames({ sampler }: Run, from: number, count: number, each: (at: number) => void): number {
  for (let at: number = 0; at < count; at += 1) {
    sampler.frame((from + at) * FRAME, true, 'hideout', 0);
    each(at);
  }
  return from + count;
}

void test('a report says how long the page worked on a frame, how long the card did, and how many frames waited for it', (): void => {
  const run: Run = start();
  const next: number = frames(run, 1, 40, (at: number): void => {
    run.sampler.worked(at % 2 === 0 ? 4 : 6, at % 4 === 0 ? 3 : 1);
    if (at % 10 === 0) run.sampler.timed(at === 0 ? 90 : 11.111);
  });
  run.sampler.end(next * FRAME, 'left');
  assert.deepEqual(run.windows.map(measured), [[5, 11.11, 1.5]], 'the middle time on the card, so one slow frame does not decide it');
});

void test('a card that cannot be timed is reported as unknown, not as free', (): void => {
  const run: Run = start();
  const next: number = frames(run, 1, 20, (): void => run.sampler.worked(3, 0));
  run.sampler.end(next * FRAME, 'left');
  assert.equal(run.windows[0]?.gpuMs, null);
});

void test('each report starts afresh, and work outside play is not counted', (): void => {
  const run: Run = start();
  run.sampler.worked(500, 9);
  run.sampler.timed(500);
  let next: number = frames(run, 1, 20, (): void => {
    run.sampler.worked(8, 2);
    run.sampler.timed(20);
  });
  run.sampler.end(next * FRAME, 'hidden');
  run.sampler.worked(500, 9);
  next = frames(run, next, 20, (): void => run.sampler.worked(2, 0));
  run.sampler.end(next * FRAME, 'left');
  assert.deepEqual(run.windows.map(measured), [[8, 20, 2], [2, null, 0]]);
});
