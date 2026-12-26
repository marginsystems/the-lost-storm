import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settle } from '../test/backend-support.ts';
import type { WarmPace } from './render/paced-work.ts';
import { STEADY_PACE } from './render/paced-work.ts';
import type { ShaderReport } from './render/shader-share.ts';
import type { TitleWarm, TitleWork } from './title-warm.ts';
import { createTitleWarm } from './title-warm.ts';

interface Bench {
  readonly warm: TitleWarm;
  readonly log: string[];
  readonly leave: () => void;
  readonly finishBoot: () => void;
  readonly enter: () => void;
  readonly pace: () => WarmPace;
}

function unset(): void {
  assert.fail('the boot warm-up has not started');
}

function bench(): Bench {
  const log: string[] = [];
  let onTitle: boolean = true;
  let finish: () => void = unset;
  let entering: boolean = false;
  let given: WarmPace = STEADY_PACE;
  const step = (what: string): (() => Promise<void>) => (): Promise<void> => Promise.resolve(void log.push(what));
  const work: TitleWork = { steered: (): boolean => entering, compile: step('compile'), prime: step('prime'), primeCovered: step('prime covered'), counted: (last: () => Promise<void>, report: ShaderReport): Promise<void> => last().then((): void => report(1, 1)), draw: (): void => void log.push('draw'), loadRest: step('load rest'), followHero: step('follow hero'), crossMist: step('cross mist'), warmHud: (): void => void log.push('warm hud') };
  const warm: TitleWarm = createTitleWarm(work, (): boolean => onTitle);
  void warm.behind((pace: WarmPace): Promise<void> => {
    given = pace;
    return new Promise<void>((resolve: () => void): void => {
      finish = resolve;
    });
  });
  return {
    warm,
    log,
    leave: (): void => {
      onTitle = false;
    },
    finishBoot: (): void => finish(),
    enter: (): void => {
      entering = true;
    },
    pace: (): WarmPace => given,
  };
}

void test('a player who enters before the area is ready makes it hurry, and arrives only once the passes are compiled, once more with the area in place, and primed', async (): Promise<void> => {
  const { warm, log, leave, finishBoot, pace } = bench();
  assert.equal(pace().hurried(), false);
  leave();
  let arrived: boolean = false;
  const arriving: Promise<void> = (async (): Promise<void> => {
    await warm.arrive();
    arrived = true;
  })();
  await settle();
  assert.equal(pace().hurried(), true);
  assert.deepEqual(log, ['compile']);
  assert.equal(arrived, false);
  finishBoot();
  await arriving;
  assert.deepEqual(log, ['compile', 'compile', 'prime covered']);
});

void test('the light of the cover hears of the last stretch, and only once the area itself is ready', async (): Promise<void> => {
  const { warm, leave, finishBoot } = bench();
  leave();
  const shares: number[] = [];
  const arriving: Promise<void> = warm.arrive((done: number, total: number): void => {
    shares.push(done / total);
  });
  await settle();
  assert.equal(shares.length, 0);
  finishBoot();
  await arriving;
  assert.equal(shares.at(-1), 1);
});

void test('a player who waited on the title does not have the passes compiled twice', async (): Promise<void> => {
  const { warm, log, leave, finishBoot } = bench();
  finishBoot();
  await settle();
  assert.deepEqual(log, ['compile', 'prime', 'draw']);
  leave();
  await warm.arrive();
  await warm.arrive();
  assert.deepEqual(log.filter((what: string): boolean => what === 'compile'), ['compile']);
});

void test('the area behind gives way while the gates open, and no longer once the arrival waits for it', async (): Promise<void> => {
  const { warm, enter, leave, finishBoot, pace } = bench();
  assert.equal(pace().yielding(), false);
  enter();
  assert.equal(pace().yielding(), true);
  leave();
  const arriving: Promise<void> = warm.arrive();
  assert.equal(pace().yielding(), false);
  finishBoot();
  await arriving;
});
