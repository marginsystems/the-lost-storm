import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FramePacer } from './paced-work.ts';
import { rested } from './paced-work.ts';

const FRAME_MS: number = 33;
const SLOW_MS: number = 400;
const REST_MS: number = 150;

interface Bench extends FramePacer {
  readonly frames: () => number;
}

function bench(stepMs: number): Bench {
  let time: number = 0;
  let frames: number = 0;
  let step: number = stepMs;
  return {
    frames: (): number => frames,
    now: (): number => time,
    next(): Promise<void> {
      frames += 1;
      time += Math.max(FRAME_MS, step);
      step = 0;
      return Promise.resolve();
    },
  };
}

const always = (): boolean => true;
const never = (): boolean => false;

async function restAfter(stepMs: number): Promise<number> {
  const pacer: Bench = bench(stepMs);
  await rested(pacer, REST_MS, always).next();
  return pacer.now() - stepMs;
}

void test('after a step the picture runs on for a rest, counted from the moment the step is through', async (): Promise<void> => {
  for (const rest of await Promise.all([FRAME_MS, SLOW_MS].map(restAfter))) assert.ok(rest >= REST_MS && rest < REST_MS + FRAME_MS);
});

void test('work that needs no rest goes on in the next frame', async (): Promise<void> => {
  const pacer: Bench = bench(FRAME_MS);
  await rested(pacer, REST_MS, never).next();
  assert.equal(pacer.frames(), 1);
});

void test('a rest ends as soon as it is no longer needed', async (): Promise<void> => {
  const pacer: Bench = bench(FRAME_MS);
  await rested(pacer, REST_MS, (): boolean => pacer.frames() < 3).next();
  assert.equal(pacer.frames(), 3);
});

void test('a rested pacer reads the time of the pacer it rests', (): void => {
  const pacer: Bench = bench(FRAME_MS);
  assert.equal(rested(pacer, REST_MS, always).now(), pacer.now());
});
