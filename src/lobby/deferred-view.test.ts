import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deferredView } from './deferred-view.ts';
import type { DeferredView } from './deferred-view.ts';

void test('a closed ladder paints only the latest update on opening and stays live until closed', (): void => {
  const drawn: (number | null)[] = [];
  const view: DeferredView<number | null> = deferredView((value: number | null): void => {
    drawn.push(value);
  });
  view.update(1);
  view.update(2);
  assert.equal(drawn.length, 0);
  view.setOpen(true);
  assert.deepEqual(drawn, [2]);
  view.update(3);
  view.setOpen(false);
  view.setOpen(true);
  assert.deepEqual(drawn, [2, 3]);
  view.setOpen(false);
  view.update(null);
  assert.equal(drawn.length, 2);
  view.setOpen(true);
  assert.deepEqual(drawn, [2, 3, null]);
});
