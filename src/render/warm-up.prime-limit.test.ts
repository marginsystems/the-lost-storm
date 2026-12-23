import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import type { CoverPace, FramePacer } from './paced-work.ts';
import { coverPace } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { primeUnderCover, WARM_UP } from './warm-up.ts';

const FRAME_MS: number = 16;

function clock(): FramePacer {
  let now: number = 0;
  return {
    now: (): number => now,
    next: (): Promise<void> => {
      now += FRAME_MS;
      return Promise.resolve();
    },
  };
}

function endless(primed: () => void): ShaderCompiler {
  return {
    compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
    drawOnce: (): void => undefined,
    initTexture: (): void => undefined,
    strips: (): null => null,
    primeNext: (): boolean => {
      primed();
      return true;
    },
  };
}

void test('a cover opens in the end even when there is always one more program to use for the first time', async (): Promise<void> => {
  const timer: FramePacer = clock();
  let primed: number = 0;
  const pace: CoverPace = coverPace(timer, { mark: (): number => 0, finished: (): boolean => true }, (): boolean => true);
  await primeUnderCover(endless((): void => {
    primed += 1;
  }), { pacer: pace.pacer, budget: (): number => 0 });
  const limit: number = WARM_UP.compileWaitMs;
  assert.ok(primed > 1);
  assert.ok(timer.now() >= limit && timer.now() <= limit + FRAME_MS * 2, `stopped at ${timer.now()} ms`);
});
