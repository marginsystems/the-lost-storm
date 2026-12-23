import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cardAct, createTakeGuard, nodePress, TREE_PRESS } from './tree-press.ts';
import type { TakeGuard } from './tree-press.ts';
import type { TreeNodeStatus } from './tree-status.ts';

const KINDS: readonly TreeNodeStatus['kind'][] = ['allocated', 'available', 'no_points', 'locked', 'closed'];

void test('a tap on a phone only reads a place, whatever its state', (): void => {
  for (const kind of KINDS) assert.equal(nodePress(kind, true), 'read');
});

void test('a click with a mouse takes an open place, and is refused where the place cannot be taken', (): void => {
  assert.equal(nodePress('available', false), 'take');
  assert.equal(nodePress('allocated', false), 'read');
  for (const kind of ['no_points', 'locked', 'closed'] as const) assert.equal(nodePress(kind, false), 'refuse');
});

void test('the card on a phone carries the button that takes, and with a mouse only the way back', (): void => {
  assert.equal(cardAct('available', false, true), 'take');
  assert.equal(cardAct('available', false, false), 'none');
  assert.equal(cardAct('allocated', true, true), 'give_back');
  assert.equal(cardAct('allocated', true, false), 'give_back');
  assert.equal(cardAct('allocated', false, true), 'none');
  assert.equal(cardAct('locked', false, true), 'none');
});

void test('a double tap on the button does not give the place straight back', (): void => {
  let now: number = 5000;
  const guard: TakeGuard = createTakeGuard((): number => now);
  assert.equal(guard.settling('tempered_body'), false);
  guard.took('tempered_body');
  now += 200;
  assert.equal(guard.settling('tempered_body'), true);
  assert.equal(guard.settling('heavy_hands'), false);
  now += TREE_PRESS.settleMs;
  assert.equal(guard.settling('tempered_body'), false);
});

void test('the line on a place shakes only when a click on it was refused', (): void => {
  const css: string = readFileSync(new URL('./tree.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.chart-card.deny .tree-tip-status {\n  animation: tree-deny'));
  assert.ok(!css.includes('\n.tree-tip-status {\n  animation'));
});
