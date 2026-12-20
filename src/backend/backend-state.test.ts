import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BackendState } from './backend.ts';
import { createBackendState } from './backend-state.ts';

void test('the state starts offline and tells listeners only about changes', (): void => {
  const cell = createBackendState();
  const seen: BackendState[] = [];
  cell.subscribe((state: BackendState): void => {
    seen.push(state);
  });
  assert.equal(cell.get(), 'offline');
  cell.set('offline');
  cell.set('cloud');
  cell.set('cloud');
  assert.deepEqual(seen, ['cloud']);
});

void test('a paused state stays stopped except for sign-out', (): void => {
  const cell = createBackendState();
  cell.set('cloud');
  cell.pause();
  assert.equal(cell.get(), 'stopped');
  cell.set('cloud');
  cell.set('offline');
  assert.equal(cell.get(), 'stopped');
  cell.set('signed-out');
  assert.equal(cell.get(), 'signed-out');
  cell.set('cloud');
  assert.equal(cell.get(), 'signed-out');
});
