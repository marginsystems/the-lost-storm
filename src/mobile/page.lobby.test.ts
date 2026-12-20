import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE } from './page.ts';

void test('a finger scrolls the lobby panels on a phone, while the lobby screen itself stays still', (): void => {
  const scrollable: readonly string[] = PAGE.scrollable.split(', ');
  for (const list of ['.lobby-column', '.lobby-side']) assert.ok(scrollable.includes(list), list);
  assert.ok(!scrollable.includes('.lobby-screen'));
  assert.ok(!scrollable.includes('#lobby'));
});
