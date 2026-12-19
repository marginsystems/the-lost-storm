import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLine, readServerFrame } from './live-protocol.ts';
import type { ChatLine, ServerFrame } from './live-protocol.ts';

const SYSTEM_RAW: Readonly<Record<string, unknown>> = {
  id: 42,
  from: null,
  name: 'The Lost Storm',
  text: 'Ada defeated Reeve, Keeper of the Ledger.',
  at: '2026-12-16T12:00:00.000Z',
  own: true,
  system: true,
  resident: true,
  voice: 'a'.repeat(64),
  to: 'Bo',
};

void test('readLine parses system announcements, forces own false, keeps the player the line is about, and omits resident or voice fields', (): void => {
  const parsed: ChatLine | null = readLine(SYSTEM_RAW);
  assert.deepEqual(parsed, {
    id: 42,
    from: null,
    name: 'The Lost Storm',
    text: 'Ada defeated Reeve, Keeper of the Ledger.',
    at: '2026-12-16T12:00:00.000Z',
    own: false,
    system: true,
    to: 'Bo',
  });
  const frame: ServerFrame | null = readServerFrame(JSON.stringify({ type: 'said', line: SYSTEM_RAW }));
  assert.deepEqual(frame, { type: 'said', line: parsed });
});

void test('a system line from a server that names no player reads as before', (): void => {
  const parsed: ChatLine | null = readLine({ ...SYSTEM_RAW, to: undefined });
  assert.deepEqual(parsed, { id: 42, from: null, name: 'The Lost Storm', text: 'Ada defeated Reeve, Keeper of the Ledger.', at: '2026-12-16T12:00:00.000Z', own: false, system: true });
});
