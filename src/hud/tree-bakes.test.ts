import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVisibleBakes, TREE_BAKES, type VisibleBakes } from './tree-bakes.ts';

interface Chart {
  readonly bakes: VisibleBakes;
  readonly started: string[];
  readonly redraws: () => number;
  readonly show: (...sources: string[]) => void;
}

function chart(broken?: string): Chart {
  let redraws: number = 0;
  const started: string[] = [];
  const bakes: VisibleBakes = createVisibleBakes(async (source: string): Promise<void> => {
    started.push(source);
    await Promise.resolve();
    if (source === broken) throw new Error('cannot decode');
  }, (): void => {
    redraws += 1;
  });
  return {
    bakes,
    started,
    redraws: (): number => redraws,
    show(...sources: string[]): void {
      bakes.begin();
      for (const source of sources) bakes.want(source);
    },
  };
}

function settle(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

void test('the chart bakes only the latest visible sources once per batch and redraws them together', async (): Promise<void> => {
  const { bakes, started, redraws, show } = chart();
  show('offscreen');
  show('blade', 'fire', 'blade');
  await settle();
  assert.deepEqual(started, []);
  bakes.step();
  bakes.step();
  await settle();
  bakes.step();
  assert.deepEqual(started, ['blade', 'fire']);
  assert.equal(redraws(), 1);
});

void test('closing or zooming out stops the queue and an obsolete batch cannot repaint the chart', async (): Promise<void> => {
  const { bakes, started, redraws, show } = chart();
  const visible: string[] = Array.from({ length: TREE_BAKES.perFrame + 3 }, (_: unknown, index: number): string => String(index));
  show(...visible);
  bakes.step();
  show();
  await settle();
  assert.deepEqual(started, visible.slice(0, TREE_BAKES.perFrame));
  assert.equal(redraws(), 0);
  show('wind');
  bakes.step();
  await settle();
  assert.equal(started.at(-1), 'wind');
  assert.equal(redraws(), 1);
});

void test('baking pauses without chart frames, then continues from the unbaked visible pictures', async (): Promise<void> => {
  const { bakes, started, redraws, show } = chart();
  const visible: string[] = Array.from({ length: TREE_BAKES.perFrame + 1 }, (_: unknown, index: number): string => String(index));
  show(...visible);
  bakes.step();
  await settle();
  assert.deepEqual(started, visible.slice(0, TREE_BAKES.perFrame));
  assert.equal(redraws(), 1);
  bakes.step();
  await settle();
  assert.deepEqual(started, visible);
  assert.equal(redraws(), 2);
});

void test('panning can retain an in-flight source and a broken image cannot stall or loop', async (): Promise<void> => {
  const { bakes, started, redraws, show } = chart('bad');
  show('old', 'shared');
  bakes.step();
  show('shared', 'bad', 'fresh');
  await settle();
  bakes.step();
  await settle();
  show('bad');
  bakes.step();
  await settle();
  assert.deepEqual(started, ['old', 'shared', 'bad', 'fresh']);
  assert.equal(redraws(), 2);
});
