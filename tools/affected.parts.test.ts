import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AFFECTED, commandsFor, filesOfPart, parseArgs, readPart, readRepository, readSeconds, shard, TEST_SECONDS } from './affected.ts';
import type { CliOptions } from './affected.ts';

const PARTS: number = 4;

const FILES: readonly string[] = readRepository('.', AFFECTED).testFiles;

function partsOf(files: readonly string[], count: number): (readonly string[])[] {
  return Array.from({ length: count }, (_: unknown, index: number): readonly string[] => filesOfPart(files, { index: index + 1, count }));
}

function secondsOf(files: readonly string[]): number {
  return files.reduce((sum: number, file: string): number => sum + (TEST_SECONDS.get(file) ?? 0), 0);
}

void test('the parts together hold every test file of the repository exactly once', (): void => {
  assert.deepEqual(partsOf(FILES, PARTS).flat().toSorted(), FILES.toSorted());
});

void test('no part is much heavier than its fair share of the measured time', (): void => {
  const loads: readonly number[] = partsOf(FILES, PARTS).map(secondsOf);
  const fair: number = secondsOf(FILES) / PARTS;
  for (const load of loads) assert.ok(load < fair * 1.25, `a part holds ${load} s against a fair share of ${fair} s`);
});

void test('the slowest file goes first and the rest fill the lightest group', (): void => {
  const seconds: ReadonlyMap<string, number> = new Map<string, number>([['slow', 10], ['mid', 6], ['low', 5]]);
  assert.deepEqual(shard(['low', 'mid', 'slow'], 2, seconds), [['slow'], ['mid', 'low']]);
});

void test('a part with no files starts no process, so node never looks for tests by itself', (): void => {
  const options: CliOptions = parseArgs(['--run', '--part', '4/4'], 4);
  assert.deepEqual(filesOfPart(['a.test.ts'], options.part), []);
  assert.deepEqual(commandsFor([], options), []);
  assert.deepEqual(commandsFor([], { ...options, isolated: true }), []);
});

void test('an isolated run gives every file its own process under one runner', (): void => {
  const options: CliOptions = parseArgs(['--run', '--isolated', '--jobs', '4'], 4);
  assert.deepEqual(commandsFor(['a.test.ts', 'b.test.ts'], options), [['--test', '--test-concurrency=4', '--test-reporter=spec', 'a.test.ts', 'b.test.ts']]);
});

void test('a part is a number out of a count, and anything else is refused', (): void => {
  assert.deepEqual(readPart('2/4'), { index: 2, count: 4 });
  for (const wrong of ['0/4', '5/4', '2', '2/0', 'a/b', '']) assert.throws((): unknown => readPart(wrong), /is not <n>\/<count>/, wrong);
});

void test('measured seconds are positive numbers', (): void => {
  assert.throws((): unknown => readSeconds({ 'a.test.ts': 0 }));
  assert.throws((): unknown => readSeconds({ 'a.test.ts': 'slow' }));
});
