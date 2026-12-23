import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LoadProgress, Report } from './load-progress.ts';
import { ARRIVAL_LOAD, createLoadProgress, ZONE_LOAD } from './load-progress.ts';

type Part = 'ground' | 'world';

function seen(progress: LoadProgress<Part>): number[] {
  const shares: number[] = [];
  progress.follow((share: number): void => void shares.push(share));
  return shares;
}

function load(): LoadProgress<Part> {
  return createLoadProgress<Part>({ ground: 0.25, world: 0.75 });
}

void test('the share is the weighted work that is done', (): void => {
  const progress: LoadProgress<Part> = load();
  progress.begin();
  progress.report('ground', 1, 2);
  assert.equal(progress.share, 0.125);
  progress.report('world', 2, 3);
  assert.equal(progress.share, 0.625);
  progress.report('ground', 2, 2);
  progress.report('world', 3, 3);
  assert.equal(progress.share, 1);
});

void test('the light never goes back when a second pass finds more to do', (): void => {
  const progress: LoadProgress<Part> = load();
  const shares: number[] = seen(progress);
  progress.begin();
  progress.report('world', 8, 10);
  progress.report('world', 1, 40);
  progress.report('ground', 1, 1);
  for (let at: number = 1; at < shares.length; at += 1) assert.ok((shares[at] ?? 0) >= (shares[at - 1] ?? 0), shares.join(' '));
});

void test('work that was done before the cover came up is not shown as progress', (): void => {
  const progress: LoadProgress<Part> = load();
  progress.report('world', 6, 10);
  progress.begin(['world']);
  assert.equal(progress.share, 0);
  progress.report('ground', 1, 1);
  progress.report('world', 8, 10);
  assert.ok(Math.abs(progress.share - (0.25 + 0.75 * 0.2) / (0.25 + 0.75 * 0.4)) < 1e-9);
});

void test('a part that was already finished takes no share of the wait', (): void => {
  const progress: LoadProgress<Part> = load();
  progress.report('world', 10, 10);
  progress.begin(['world']);
  progress.report('ground', 1, 2);
  assert.equal(progress.share, 0.5);
});

void test('with nothing left to wait for the share is whole at once', (): void => {
  const progress: LoadProgress<Part> = load();
  progress.report('ground', 1, 1);
  progress.report('world', 0, 0);
  progress.begin(['ground', 'world']);
  assert.equal(progress.share, 1);
});

void test('the next load starts from nothing', (): void => {
  const progress: LoadProgress<Part> = load();
  const shares: number[] = seen(progress);
  progress.begin();
  progress.report('ground', 1, 1);
  progress.report('world', 1, 1);
  progress.begin();
  assert.equal(shares.at(-1), 0);
});

void test('work left over from the last load cannot light the next one, but carried work still counts', (): void => {
  const progress: LoadProgress<Part> = load();
  const oldGround: Report = progress.reporter('ground');
  const world: Report = progress.reporter('world');
  progress.begin(['world']);
  oldGround(1, 1);
  assert.equal(progress.share, 0);
  world(1, 3);
  assert.equal(progress.share, 0.25);
  progress.reporter('ground')(1, 1);
  assert.equal(progress.share, 0.5);
});

void test('the weights of each load add up to one', (): void => {
  for (const weights of [ARRIVAL_LOAD, ZONE_LOAD]) assert.ok(Math.abs(Object.values(weights).reduce((sum: number, weight: number): number => sum + weight, 0) - 1) < 1e-9);
});
