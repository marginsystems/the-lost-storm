import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE } from './page.ts';

void test('the title itself never scrolls under a finger, and the lists that open over it do', (): void => {
  const scrollable: readonly string[] = PAGE.scrollable.split(', ');
  assert.ok(!scrollable.includes('#title'));
  for (const list of ['.dropdown-list', '.fb', '.title-fold-inner', '.lobby-dock']) assert.ok(scrollable.includes(list), list);
});

void test('a swipe scrolls the open monster details without scrolling the combat surface', (): void => {
  const scrollable: readonly string[] = PAGE.scrollable.split(', ');
  assert.ok(scrollable.includes('.target-info'));
  for (const surface of ['.tc', '.hud', '.hud-target', '.hud-boss']) assert.ok(!scrollable.includes(surface));
});
