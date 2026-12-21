import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { canAllocate, holdingTrunk } from '../../sim/progression.ts';
import { treeNodeStatus, treeStateKey } from './tree-status.ts';

const CONTENT: Content = loadContent();

void test('one shared trunk yields the same access as simulation for the whole chart', (): void => {
  for (const allocated of [[], ['stone_thunderclap'], ['stone_thunderclap', 'tempered_body', 'echo_storm_mid']]) {
    const trunk: readonly string[] = holdingTrunk(CONTENT, allocated);
    for (const place of CONTENT.skillTree) {
      const status = treeNodeStatus(CONTENT, allocated, 2, place, trunk);
      assert.equal(status.kind === 'available', canAllocate(CONTENT, allocated, 2, place.id), place.id);
    }
  }
});

void test('reopening reuses marks until a point, equipment or an in-place allocation changes reachability', (): void => {
  const allocated: string[] = ['stone_thunderclap'];
  const before: string = treeStateKey(allocated, 1, null);
  assert.equal(treeStateKey([...allocated], 4, null), before);
  assert.notEqual(treeStateKey(allocated, 0, null), before);
  assert.notEqual(treeStateKey(allocated, 1, 'blade'), before);
  allocated.push('tempered_body');
  assert.notEqual(treeStateKey(allocated, 1, null), before);
  allocated.pop();
  assert.equal(treeStateKey(allocated, 1, null), before);
});
