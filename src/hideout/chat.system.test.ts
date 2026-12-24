import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { ChatEntry, ChatState } from './chat.ts';
import { EMPTY_CHAT, receive } from './chat.ts';

const ANNOUNCEMENT: ChatLine = {
  id: 10,
  from: null,
  name: 'The Lost Storm',
  text: 'Ada defeated Timekeeper, the Seeker.',
  at: '2026-12-16T12:00:00.000Z',
  own: false,
  system: true,
};

void test('system announcements never mark as own and never add autocomplete names', (): void => {
  let state: ChatState = receive(EMPTY_CHAT, { type: 'welcome', you: 'c1', chat: [ANNOUNCEMENT] });
  assert.deepEqual(state.names, []);
  const first: ChatEntry | undefined = state.entries[0];
  assert.ok(first !== undefined && first.kind === 'line');
  assert.equal(first.own, false);
  assert.equal(first.line.system, true);

  state = receive(state, { type: 'said', line: { ...ANNOUNCEMENT, id: 11, from: 'c1', own: true } });
  assert.deepEqual(state.names, []);
  const second: ChatEntry | undefined = state.entries[1];
  assert.ok(second !== undefined && second.kind === 'line');
  assert.equal(second.own, false);
});
