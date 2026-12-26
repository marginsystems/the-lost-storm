import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE } from './page.ts';

void test('quest choices, chat history and language options accept swipes while the game stays still', (): void => {
  const surfaces: readonly string[] = PAGE.scrollable.split(', ');
  for (const panel of ['.hud-dialogue', '.chat-scroll', '.chat-language-menu']) assert.ok(surfaces.includes(panel), panel);
  for (const surface of ['.hideout-chat', '.hud', '.tc', 'body']) assert.ok(!surfaces.includes(surface), surface);
});
