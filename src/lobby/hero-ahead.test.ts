import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHeroAhead } from './hero-ahead.ts';
import type { AheadBody, HeroAhead } from './hero-ahead.ts';

interface Made {
  readonly body: AheadBody;
  readonly done: () => void;
  readonly fail: () => void;
  readonly disposed: () => number;
}

function made(): Made {
  const ends: { done: () => void; fail: () => void } = { done: (): void => undefined, fail: (): void => undefined };
  const warmed: Promise<void> = new Promise<void>((resolve: () => void, reject: (reason: Error) => void): void => {
    ends.done = resolve;
    ends.fail = (): void => reject(new Error('lost'));
  });
  let disposed: number = 0;
  return {
    body: { warm: (): Promise<void> => warmed, dispose: (): void => { disposed += 1; } },
    done: ends.done,
    fail: ends.fail,
    disposed: (): number => disposed,
  };
}

const untilDone = (work: Promise<void>): Promise<void> => work;

void test('a body prepared ahead is kept alive until the lobby lets go of it', async (): Promise<void> => {
  const ahead: HeroAhead = createHeroAhead(untilDone);
  const mage: Made = made();
  const work: Promise<void> = ahead.ready('mage', (): AheadBody => mage.body);
  assert.equal(ahead.running, true);
  mage.done();
  await work;
  assert.deepEqual([ahead.running, mage.disposed()], [false, 0]);
  ahead.release();
  ahead.release();
  assert.equal(mage.disposed(), 1);
});

void test('the same body is built once, whether it is still being prepared or already kept', async (): Promise<void> => {
  const ahead: HeroAhead = createHeroAhead(untilDone);
  const mage: Made = made();
  let built: number = 0;
  const make = (): AheadBody => {
    built += 1;
    return mage.body;
  };
  const work: Promise<void> = ahead.ready('mage', make);
  await ahead.ready('mage', make);
  mage.done();
  await work;
  await ahead.ready('mage', make);
  assert.equal(built, 1);
});

void test('leaving the lobby mid-way frees the body only once its preparation has ended', async (): Promise<void> => {
  const ahead: HeroAhead = createHeroAhead(untilDone);
  const mage: Made = made();
  const work: Promise<void> = ahead.ready('mage', (): AheadBody => mage.body);
  ahead.release();
  assert.deepEqual([ahead.running, mage.disposed()], [false, 0]);
  mage.done();
  await work;
  assert.equal(mage.disposed(), 1);
});

void test('a preparation that runs past its limit stops holding other work, and its body stays so its shaders can still finish', async (): Promise<void> => {
  const ahead: HeroAhead = createHeroAhead((): Promise<void> => Promise.resolve());
  const mage: Made = made();
  await ahead.ready('mage', (): AheadBody => mage.body);
  assert.deepEqual([ahead.running, mage.disposed()], [false, 0]);
  ahead.release();
  assert.equal(mage.disposed(), 1);
});

void test('a failed preparation is freed and can be asked for again', async (): Promise<void> => {
  const ahead: HeroAhead = createHeroAhead(untilDone);
  const lost: Made = made();
  const work: Promise<void> = ahead.ready('mage', (): AheadBody => lost.body);
  lost.fail();
  await work;
  assert.deepEqual([ahead.running, lost.disposed()], [false, 1]);
  const again: Made = made();
  const retry: Promise<void> = ahead.ready('mage', (): AheadBody => again.body);
  again.done();
  await retry;
  assert.equal(again.disposed(), 0);
});

void test('a second body replaces the kept one, and nothing is asked for when its files are missing', async (): Promise<void> => {
  const ahead: HeroAhead = createHeroAhead(untilDone);
  const mage: Made = made();
  const man: Made = made();
  mage.done();
  man.done();
  await ahead.ready('mage', (): AheadBody => mage.body);
  await ahead.ready('man', (): null => null);
  assert.deepEqual([ahead.running, mage.disposed()], [false, 0]);
  await ahead.ready('man', (): AheadBody => man.body);
  assert.deepEqual([mage.disposed(), man.disposed()], [1, 0]);
});
