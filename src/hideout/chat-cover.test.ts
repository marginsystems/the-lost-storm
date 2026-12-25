import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onlyItsChip } from './chat-cover.ts';

void test('a docked chat covers the world with its sheet only while it is unfolded, whatever the desktop remembers', (): void => {
  assert.equal(onlyItsChip({ docked: true, unfolded: false, minimized: false }), true);
  assert.equal(onlyItsChip({ docked: true, unfolded: false, minimized: true }), true);
  assert.equal(onlyItsChip({ docked: true, unfolded: true, minimized: true }), false);
});

void test('on a desktop only a minimized chat shrinks to its chip', (): void => {
  assert.equal(onlyItsChip({ docked: false, unfolded: false, minimized: false }), false);
  assert.equal(onlyItsChip({ docked: false, unfolded: false, minimized: true }), true);
});
