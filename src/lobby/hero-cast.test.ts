import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHeroCast, HERO_CAST, shadowShare } from './hero-cast.ts';
import type { CastBody, HeroCast } from './hero-cast.ts';

const FRAME: number = 1 / 60;

interface Later<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason: Error) => void;
}

function later<T>(): Later<T> {
  const ends: { resolve: (value: T) => void; reject: (reason: Error) => void } = { resolve: (): void => undefined, reject: (): void => undefined };
  const promise: Promise<T> = new Promise<T>((resolve: (value: T) => void, reject: (reason: Error) => void): void => {
    ends.resolve = resolve;
    ends.reject = reject;
  });
  return { promise, resolve: (value: T): void => ends.resolve(value), reject: (reason: Error): void => ends.reject(reason) };
}

interface FakeBody extends CastBody {
  readonly name: string;
  readonly done: () => void;
  readonly fail: () => void;
  readonly log: string[];
  amount: number;
  casts: boolean;
}

function fake(name: string): FakeBody {
  const { promise, resolve, reject }: Later<void> = later<void>();
  const body: FakeBody = {
    name,
    log: [],
    amount: -1,
    casts: false,
    done: (): void => resolve(),
    fail: (): void => reject(new Error('lost')),
    prepare: (): Promise<void> => promise,
    enter: (): void => void body.log.push('enter'),
    leave: (): void => void body.log.push('leave'),
    dispose: (): void => void body.log.push('dispose'),
    show(amount: number, casts: boolean): void {
      body.amount = amount;
      body.casts = casts;
    },
  };
  return body;
}

function turns(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

function castOf(capacity: number = 7): HeroCast<FakeBody> {
  return createHeroCast<FakeBody>({ capacity: (): number => capacity, leads: (): void => undefined, failed: (): void => undefined });
}

async function standing(cast: HeroCast<FakeBody>, name: string): Promise<FakeBody> {
  const body: FakeBody = fake(name);
  body.done();
  cast.want(name, (): FakeBody => body, false);
  await turns();
  return body;
}

function run(cast: HeroCast<FakeBody>, seconds: number, each: () => void = (): void => undefined): void {
  for (let at: number = 0; at < seconds; at += FRAME) {
    cast.step(FRAME, false);
    each();
  }
}

void test('the first hero stands whole before the lobby is seen, and fades in when it is already on screen', async (): Promise<void> => {
  const unseen: HeroCast<FakeBody> = castOf();
  assert.equal((await standing(unseen, 'bram')).amount, 1);
  const seen: HeroCast<FakeBody> = castOf();
  const late: FakeBody = fake('late');
  late.done();
  seen.want('late', (): FakeBody => late, true);
  await turns();
  assert.equal(late.amount, 0);
});

void test('the hero on stage stays whole until the next one is ready, and the two are never seen through each other', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  const bram: FakeBody = await standing(cast, 'bram');
  const isolde: FakeBody = fake('isolde');
  cast.want('isolde', (): FakeBody => isolde, true);
  run(cast, 3);
  assert.deepEqual([bram.amount, isolde.log.length, cast.busy], [1, 0, true]);
  isolde.done();
  await turns();
  run(cast, 1.5, (): void => assert.ok(Math.min(bram.amount, isolde.amount) <= HERO_CAST.handover));
  assert.deepEqual([bram.amount, isolde.amount, bram.log, cast.busy], [0, 1, ['enter', 'leave'], false]);
});

void test('the old hero starts to leave on the frame of the click and neither of the two ever jumps', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  const bram: FakeBody = await standing(cast, 'bram');
  const isolde: FakeBody = fake('isolde');
  isolde.done();
  await cast.ahead('isolde', (): FakeBody => isolde);
  cast.want('isolde', (): FakeBody => assert.fail('built twice'), true);
  assert.deepEqual([cast.lead?.name, isolde.log], ['isolde', ['enter']]);
  let last: number = 0;
  let sooner: number = bram.amount;
  cast.step(FRAME, false);
  assert.ok(bram.amount < sooner, 'the click changed nothing on its own frame');
  run(cast, 1, (): void => {
    assert.ok(isolde.amount - last < 0.15);
    assert.ok(sooner - bram.amount < 0.15);
    last = isolde.amount;
    sooner = bram.amount;
  });
  assert.equal(last, 1);
});

void test('building a body ahead of any pick does not count as a change on stage, but waiting for a picked one does', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  await standing(cast, 'bram');
  const isolde: FakeBody = fake('isolde');
  void cast.ahead('isolde', (): FakeBody => isolde);
  assert.deepEqual([cast.busy, cast.awaiting], [false, false]);
  cast.want('isolde', (): FakeBody => assert.fail('built twice'), true);
  assert.deepEqual([cast.busy, cast.awaiting], [true, true]);
  isolde.done();
  await turns();
  assert.equal(cast.awaiting, false);
  run(cast, 1.5);
  assert.equal(cast.busy, false);
});

void test('switching back and forth reuses both bodies and turns a fade around where it stands', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  const bram: FakeBody = await standing(cast, 'bram');
  const isolde: FakeBody = await standing(cast, 'isolde');
  run(cast, 0.12);
  const before: number = bram.amount;
  assert.ok(before > 0 && before < 1);
  cast.want('bram', (): FakeBody => assert.fail('built twice'), true);
  cast.step(FRAME, false);
  assert.ok(Math.abs(bram.amount - before) < 0.15);
  run(cast, 1.5);
  assert.deepEqual([bram.amount, isolde.amount, bram.log.includes('dispose'), isolde.log.includes('dispose')], [1, 0, false, false]);
});

void test('nobody stands on an empty stage, and between two heroes it is empty only for a moment', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  assert.equal(cast.absence, 1);
  await standing(cast, 'bram');
  assert.equal(cast.absence, 0);
  await standing(cast, 'isolde');
  let most: number = 0;
  let empty: number = 0;
  run(cast, 1.5, (): void => {
    most = Math.max(most, cast.absence);
    if (cast.absence > 0.5) empty += FRAME;
  });
  assert.ok(most > 0.5);
  assert.ok(empty < 0.25, `the stage stood empty for ${empty} s`);
  assert.equal(cast.absence, 0);
});

void test('a second pick while the first is still being built wins, and the first never comes on stage', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  await standing(cast, 'bram');
  const isolde: FakeBody = fake('isolde');
  const morrow: FakeBody = fake('morrow');
  cast.want('isolde', (): FakeBody => isolde, true);
  cast.want('morrow', (): FakeBody => morrow, true);
  morrow.done();
  await turns();
  isolde.done();
  await turns();
  assert.deepEqual([cast.lead?.name, isolde.log], ['morrow', []]);
});

void test('one body casts the shadow at a time, and it fades to nothing as the two change over', (): void => {
  assert.equal(shadowShare([1]), 1);
  assert.equal(shadowShare([0.5, 0.5]), 0);
  assert.ok(shadowShare([0.9, 0.1]) > 0.7);
  assert.equal(shadowShare([]), 0);
});

void test('no more bodies are kept than the device may hold, and the ones on stage are never the ones let go', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf(2);
  const bram: FakeBody = await standing(cast, 'bram');
  const isolde: FakeBody = await standing(cast, 'isolde');
  run(cast, 1.5);
  await cast.ahead('extra', (): FakeBody => assert.fail('no room to prepare ahead'));
  const morrow: FakeBody = await standing(cast, 'morrow');
  run(cast, 1.5);
  assert.deepEqual([bram.log.at(-1), isolde.log.at(-1), morrow.log.at(-1)], ['dispose', 'leave', 'enter']);
});

void test('leaving the lobby frees every body but the one on stage, and one still being built once it is done', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  const bram: FakeBody = await standing(cast, 'bram');
  const isolde: FakeBody = fake('isolde');
  void cast.ahead('isolde', (): FakeBody => isolde);
  cast.release();
  assert.deepEqual(isolde.log, []);
  isolde.done();
  await turns();
  assert.deepEqual([isolde.log, bram.log, bram.amount], [['dispose'], ['enter'], 1]);
});

void test('a body that cannot be built leaves the old hero standing and can be asked for again', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  const bram: FakeBody = await standing(cast, 'bram');
  const lost: FakeBody = fake('isolde');
  cast.want('isolde', (): FakeBody => lost, true);
  lost.fail();
  await turns();
  run(cast, 1);
  assert.deepEqual([bram.amount, lost.log], [1, ['dispose']]);
  assert.equal((await standing(cast, 'isolde')).log[0], 'enter');
});

void test('a player who asked for less motion gets the next hero at once', async (): Promise<void> => {
  const cast: HeroCast<FakeBody> = castOf();
  const bram: FakeBody = await standing(cast, 'bram');
  const isolde: FakeBody = await standing(cast, 'isolde');
  cast.step(FRAME, true);
  assert.deepEqual([bram.amount, isolde.amount], [0, 1]);
});
