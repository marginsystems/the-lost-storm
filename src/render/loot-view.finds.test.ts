import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GroundItem } from '../../sim/world/types.ts';
import { hiddenWhileLoading } from './loot-view.ts';

const DROP: GroundItem = { id: 1, pos: { x: 0, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'gold', amount: 1 }, age: 0, kept: false, find: null };

void test('a find whose model is still on its way shows its bolt alone, never a plain bundle in its place', (): void => {
  assert.equal(hiddenWhileLoading({ ...DROP, find: 'blade' }, true), true);
  assert.equal(hiddenWhileLoading({ ...DROP, find: 'blade' }, false), false);
});

void test('any other drop keeps its stand-in, so nothing on the ground goes unseen', (): void => {
  assert.equal(hiddenWhileLoading(DROP, true), false);
});
