import assert from 'node:assert/strict';
import { test } from 'node:test';
import { treeContents, type ChartContents as Contents } from './tree-contents.ts';
import type { PlaceAdvice } from './tree-search.ts';

function build(log: string[]): Contents {
  log.push('build');
  return {
    warm: (): void => void log.push('warm'),
    update: (dt: number): void => void log.push(`frame ${dt}`),
    point: (advice: PlaceAdvice): void => void log.push(advice.at),
    refresh: (): void => void log.push('refresh'),
  };
}

void test('phone gate and warm-up never allocate the skill tree, which is built once for its first opening', (): void => {
  const log: string[] = [];
  const panel: Contents = treeContents('mobile', (): Contents => build(log));
  panel.warm();
  panel.update(0);
  assert.deepEqual(log, []);
  panel.refresh();
  panel.update(1);
  panel.refresh();
  assert.deepEqual(log, ['build', 'refresh', 'frame 1', 'refresh']);
});

void test('phone advice can point at a node before the pending overlay opens', (): void => {
  const log: string[] = [];
  const panel: Contents = treeContents('mobile', (): Contents => build(log));
  panel.point({ from: 'sword', places: ['guard'], at: 'guard' });
  panel.refresh();
  assert.deepEqual(log, ['build', 'guard', 'refresh']);
});

void test('desktop still prepares the chart before opening', (): void => {
  const log: string[] = [];
  const panel: Contents = treeContents('desktop', (): Contents => build(log));
  assert.deepEqual(log, ['build']);
  panel.warm();
  assert.deepEqual(log, ['build', 'warm']);
});
