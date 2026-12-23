import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Timers } from './backend/backend.ts';
import { WARM_UP } from './render/warm-up.ts';
import { compilePasses } from './zone-show.ts';

const NEVER: Timers = { after: (): (() => void) => (): void => undefined };

void test('a frame that cannot be compiled ahead never fails the area it was compiled for', async (): Promise<void> => {
  await compilePasses({ compileFrame: (): Promise<void> => Promise.reject(new Error('the driver gave up')) }, NEVER);
  await compilePasses({
    compileFrame: (): Promise<void> => {
      throw new Error('a pass threw');
    },
  }, NEVER);
});

void test('a compile that never ends is waited for only so long', async (): Promise<void> => {
  const asked: number[] = [];
  const timers: Timers = {
    after: (ms: number, run: () => void): (() => void) => {
      asked.push(ms);
      queueMicrotask(run);
      return (): void => undefined;
    },
  };
  await compilePasses({ compileFrame: (): Promise<void> => new Promise<void>((): void => undefined) }, timers);
  assert.deepEqual(asked, [WARM_UP.compileWaitMs]);
});
