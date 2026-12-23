import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AreaFiles, FetchAhead } from './fetch-ahead.ts';
import { createFetchAhead } from './fetch-ahead.ts';

const HALL: AreaFiles = area(['wall', 'floor', 'lamp']);
const CAMP: AreaFiles = area(['floor', 'tent', 'fire']);
const GATE: AreaFiles = area(['lamp', 'gate', 'tent']);

interface Bench {
  readonly ahead: FetchAhead;
  readonly asked: string[];
}

function area(files: readonly string[]): AreaFiles {
  return (): ReadonlySet<string> => new Set<string>(files);
}

function always(): boolean {
  return true;
}

function bench(broken: string | null = null, thrifty: boolean = false): Bench {
  const asked: string[] = [];
  const keep = (path: string): Promise<void> => {
    asked.push(path);
    return path === broken ? Promise.reject(new Error('offline')) : Promise.resolve();
  };
  return { asked, ahead: createFetchAhead({ keep, thrifty: (): boolean => thrifty }) };
}

void test('only what the next areas need beyond this one is fetched, area by area, each file once', async (): Promise<void> => {
  const { ahead, asked } = bench();
  await ahead(HALL, [CAMP, GATE], always);
  assert.deepEqual(asked, ['tent', 'fire', 'gate']);
});

void test('walking on and back fetches nothing twice', async (): Promise<void> => {
  const { ahead, asked } = bench();
  await ahead(HALL, [CAMP], always);
  await ahead(CAMP, [HALL, GATE], always);
  assert.deepEqual(asked, ['tent', 'fire', 'gate']);
});

void test('leaving the area stops it before the next file', async (): Promise<void> => {
  const { ahead, asked } = bench();
  await ahead(HALL, [CAMP, GATE], (): boolean => asked.length < 1);
  assert.deepEqual(asked, ['tent']);
});

void test('a lost line ends it quietly, and the same file is tried again next time', async (): Promise<void> => {
  const { ahead, asked } = bench('fire');
  await ahead(HALL, [CAMP, GATE], always);
  assert.deepEqual(asked, ['tent', 'fire']);
  await ahead(HALL, [CAMP], always);
  assert.deepEqual(asked, ['tent', 'fire', 'fire']);
});

void test('a player who saves data gets nothing ahead', async (): Promise<void> => {
  const { ahead, asked } = bench(null, true);
  await ahead(HALL, [CAMP], always);
  assert.deepEqual(asked, []);
});
