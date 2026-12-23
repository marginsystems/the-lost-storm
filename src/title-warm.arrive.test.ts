import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settle } from '../test/backend-support.ts';
import type { TitleWarm, TitleWork } from './title-warm.ts';
import { createTitleWarm } from './title-warm.ts';

interface Bench {
  readonly warm: TitleWarm;
  readonly log: string[];
  readonly leave: () => void;
  readonly finishBoot: () => void;
  readonly hurried: () => boolean;
}

const never = (): boolean => false;

function unset(): void {
  assert.fail('the boot warm-up has not started');
}

function bench(): Bench {
  const log: string[] = [];
  let onTitle: boolean = true;
  let finish: () => void = unset;
  let hurried: () => boolean = never;
  const step = (what: string): (() => Promise<void>) => (): Promise<void> => Promise.resolve(void log.push(what));
  const work: TitleWork = { compile: step('compile'), prime: step('prime'), primeCovered: step('prime covered'), draw: (): void => void log.push('draw'), loadRest: step('load rest'), warmHud: (): void => void log.push('warm hud') };
  const warm: TitleWarm = createTitleWarm(work, (): boolean => onTitle);
  void warm.behind((rushing: () => boolean): Promise<void> => {
    hurried = rushing;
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
    hurried: (): boolean => hurried(),
  };
}

void test('a player who enters before the area is ready makes it hurry, and arrives only once the passes are compiled and primed', async (): Promise<void> => {
  const { warm, log, leave, finishBoot, hurried } = bench();
  assert.equal(hurried(), false);
  leave();
  let arrived: boolean = false;
  const arriving: Promise<void> = warm.arrive().then((): void => {
    arrived = true;
  });
  await settle();
  assert.equal(hurried(), true);
  assert.deepEqual(log, ['compile']);
  assert.equal(arrived, false);
  finishBoot();
  await arriving;
  assert.deepEqual(log, ['compile', 'prime covered']);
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
