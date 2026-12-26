import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TitleWarm, TitleWork } from './title-warm.ts';
import { createTitleWarm } from './title-warm.ts';

interface Bench {
  readonly warm: TitleWarm;
  readonly log: string[];
}

function bench(leavesDuring: string | null, starts: boolean = true): Bench {
  const log: string[] = [];
  let onTitle: boolean = starts;
  const did = (what: string): void => {
    log.push(what);
    if (what === leavesDuring) onTitle = false;
  };
  const step = (what: string): (() => Promise<void>) => (): Promise<void> => {
    did(what);
    return Promise.resolve();
  };
  const work: TitleWork = { steered: (): boolean => false, compile: step('compile'), prime: step('prime'), primeCovered: step('prime covered'), counted: (last: () => Promise<void>): Promise<void> => last(), draw: (): void => did('draw'), loadRest: step('load rest'), followHero: step('follow hero'), crossMist: step('cross mist'), warmHud: (): void => did('warm hud') };
  return { warm: createTitleWarm(work, (): boolean => onTitle), log };
}

void test('behind the title the first frame is compiled, primed and drawn in that order', async (): Promise<void> => {
  const { warm, log } = bench(null);
  await warm.behind((): Promise<void> => Promise.resolve());
  assert.deepEqual(log, ['compile', 'prime', 'draw']);
});

void test('a player who already left the title gets no compile, shader priming or extra frame', async (): Promise<void> => {
  const { warm, log } = bench(null, false);
  await warm.behind((): Promise<void> => Promise.resolve());
  assert.deepEqual(log, []);
});

void test('a player who leaves while the stage is primed is not drawn over', async (): Promise<void> => {
  const { warm, log } = bench('prime');
  await warm.behind((): Promise<void> => Promise.resolve());
  assert.deepEqual(log, ['compile', 'prime']);
});

void test('the remaining characters always load, but the HUD is warmed only on the title', async (): Promise<void> => {
  const stays: Bench = bench(null);
  await stays.warm.rest();
  assert.deepEqual(stays.log, ['load rest', 'warm hud']);
  const leaves: Bench = bench('load rest');
  await leaves.warm.rest();
  assert.deepEqual(leaves.log, ['load rest']);
});
