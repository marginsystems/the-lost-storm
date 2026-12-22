import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveEvent } from '../backend/live.ts';
import { readServerFrame, thinkFrame } from '../backend/live-protocol.ts';
import { EMPTY_CHAT, receive } from './chat.ts';
import type { ChatState } from './chat.ts';

const ON: LiveEvent = { type: 'thinking', name: 'Wayfarer', on: true };

void test('the chat knows he is thinking until he is done or the connection drops', (): void => {
  const on: ChatState = receive(EMPTY_CHAT, ON);
  assert.equal(on.thinking, 'Wayfarer');
  assert.equal(receive(on, ON), on);
  const ends: readonly LiveEvent[] = [{ type: 'thinking', name: 'Wayfarer', on: false }, { type: 'away' }, { type: 'gone' }, { type: 'welcome', you: 'a', chat: [] }];
  for (const event of ends) assert.equal(receive(on, event).thinking, null, event.type);
});

void test('the frame is read only when it is whole, and the one he sends names the player', (): void => {
  assert.deepEqual(readServerFrame(JSON.stringify({ type: 'thinking', name: 'Wayfarer', on: true })), ON);
  assert.equal(readServerFrame(JSON.stringify({ type: 'thinking', name: 'Wayfarer' })), null);
  assert.equal(readServerFrame(JSON.stringify({ type: 'thinking', name: '', on: true })), null);
  assert.deepEqual(readServerFrame(JSON.stringify({ type: 'thinking', name: 'Wayfarer', on: false, wear: ['Tall Helm', 7, '', 'x'.repeat(500)] })), { type: 'thinking', name: 'Wayfarer', on: false, wear: ['Tall Helm'] });
  assert.deepEqual(JSON.parse(thinkFrame('Wren', true)), { type: 'thinking', to: 'Wren', on: true });
  assert.deepEqual(JSON.parse(thinkFrame('Wren', false, ['Tall Helm'])), { type: 'thinking', to: 'Wren', on: false, wear: ['Tall Helm'] });
});
