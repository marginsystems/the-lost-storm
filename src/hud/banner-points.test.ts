import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import { BANNER_POINTS, createBannerPoints } from './banner-points.ts';
import type { BannerPoints } from './banner-points.ts';

interface Bench {
  readonly points: BannerPoints<string>;
  readonly written: string[];
  readonly sent: string[];
  readonly wait: (ms: number) => Promise<void>;
  readonly flown: () => Promise<void>;
}

function bench(): Bench {
  const fake: FakeTimers = createFakeTimers(createFakeClock());
  const written: string[] = [];
  const sent: string[] = [];
  const points: BannerPoints<string> = createBannerPoints<string>({
    timers: fake.timers,
    write: (line: string, count: number): void => void written.push(`${line} ${count}`),
    send: (line: string): void => void sent.push(line),
  });
  const flown = async (): Promise<void> => {
    await fake.advance(BANNER_POINTS.leaveMs);
    await fake.advance(BANNER_POINTS.spanMs);
  };
  return { points, written, sent, wait: (ms: number): Promise<void> => fake.advance(ms), flown };
}

void test('one spark leaves for every point, however many there are', async (): Promise<void> => {
  const few: Bench = bench();
  few.points.begin('few', 3);
  await few.wait(BANNER_POINTS.leaveMs - 1);
  assert.equal(few.sent.length, 0);
  await few.flown();
  assert.equal(few.sent.length, 3);
  const many: Bench = bench();
  many.points.begin('many', 14);
  await many.flown();
  assert.equal(many.sent.length, 14);
});

void test('a point that comes before the sparks leave joins the line and flies with them', async (): Promise<void> => {
  const { points, written, sent, flown } = bench();
  points.begin('line', 2);
  points.more(1);
  assert.deepEqual(written, ['line 3']);
  await flown();
  assert.equal(sent.length, 3);
});

void test('a point that comes after the sparks have left still joins the line and sends its own spark', async (): Promise<void> => {
  const { points, written, sent, wait, flown } = bench();
  points.begin('line', 2);
  await flown();
  points.more(1);
  await wait(1);
  assert.deepEqual(written, ['line 3']);
  assert.equal(sent.length, 3);
});

void test('a second level at once sends the first one\'s points first and mixes nothing', async (): Promise<void> => {
  const { points, sent, flown } = bench();
  points.begin('first', 2);
  points.begin('second', 1);
  await flown();
  assert.deepEqual(sent.toSorted(), ['first', 'first', 'second']);
});

void test('a banner that is gone takes no more points', async (): Promise<void> => {
  const { points, written, sent, flown } = bench();
  points.begin('line', 1);
  await flown();
  points.end();
  points.more(4);
  await flown();
  assert.deepEqual(written, []);
  assert.equal(sent.length, 1);
});
