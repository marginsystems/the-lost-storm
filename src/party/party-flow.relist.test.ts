import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveEvent, LiveListener } from '../backend/live.ts';
import { createPartyFlow } from './party-flow.ts';

interface Rig {
  readonly sent: unknown[];
  readonly live: { finds: boolean };
  emit(event: LiveEvent): void;
}

const WELCOME: LiveEvent = { type: 'welcome', you: 'c1', chat: [] };
const GONE: LiveEvent = { type: 'gone' };

function listed(open: boolean): LiveEvent {
  return { type: 'party', frame: { type: 'party_state', members: [], open } };
}

function rig(): Rig {
  const sent: unknown[] = [];
  const listeners: LiveListener[] = [];
  const live = { finds: true };
  createPartyFlow({
    live: {
      canParty: (): boolean => true,
      canFind: (): boolean => live.finds,
      party: (frame: string): boolean => sent.push(JSON.parse(frame)) > 0,
      subscribe: (listener: LiveListener): (() => void) => {
        listeners.push(listener);
        return (): void => undefined;
      },
    },
  });
  return {
    sent,
    live,
    emit: (event: LiveEvent): void => {
      for (const listener of listeners) listener(event);
    },
  };
}

void test('an open listing is asked for again after a reconnect, once', (): void => {
  const r: Rig = rig();
  r.emit(listed(true));
  r.emit(GONE);
  r.emit(GONE);
  r.emit(WELCOME);
  r.emit(listed(false));
  assert.deepEqual(r.sent, [{ type: 'party_open', open: true }]);
  r.emit(GONE);
  r.emit(WELCOME);
  assert.equal(r.sent.length, 1);
});

void test('a listing that was closed, or never open, stays closed', (): void => {
  const r: Rig = rig();
  r.emit(listed(true));
  r.emit(listed(false));
  r.emit(GONE);
  r.emit(WELCOME);
  assert.deepEqual(r.sent, []);
});

void test('a server without the finder is not asked, and the next one that has it is', (): void => {
  const r: Rig = rig();
  r.emit(listed(true));
  r.emit(GONE);
  r.live.finds = false;
  r.emit(WELCOME);
  assert.deepEqual(r.sent, []);
  r.emit(GONE);
  r.live.finds = true;
  r.emit(WELCOME);
  assert.deepEqual(r.sent, [{ type: 'party_open', open: true }]);
});
