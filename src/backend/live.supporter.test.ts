import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeClock } from '../../test/backend-support.ts';
import { createLive } from './live.ts';
import type { LiveEvent, SocketHandlers } from './live.ts';

const STAND = { zone: 'hideout', x: 20, z: 18, facing: 0 } as const;
const WARDEN = { tier: 'warden', beta: true } as const;

function told(frames: readonly unknown[]): LiveEvent[] {
  const clock: FakeClock = createFakeClock();
  const events: LiveEvent[] = [];
  const opened: SocketHandlers[] = [];
  const live = createLive({
    serverUrl: 'http://localhost:8787',
    open: (_: string, handlers: SocketHandlers) => {
      opened.push(handlers);
      return { send: (): boolean => true, close: (): void => undefined };
    },
    token: (): string => 'secret-token',
    clock: clock.read,
    timers: createFakeTimers(clock).timers,
    random: (): number => 1,
  });
  live.subscribe((event: LiveEvent): void => {
    if (event.type === 'supporter' || event.type === 'look') events.push(event);
  });
  live.update(STAND);
  opened[0]?.open();
  for (const frame of frames) opened[0]?.message(JSON.stringify(frame));
  return events;
}

void test('the welcome carries the own mark and a later frame changes it, each told once', (): void => {
  assert.deepEqual(told([{ type: 'welcome', you: 'c1', chat: [], supporter: WARDEN }, { type: 'supporter', supporter: WARDEN }, { type: 'supporter', supporter: null }]), [
    { type: 'supporter', supporter: WARDEN },
    { type: 'supporter', supporter: null },
  ]);
});

void test('a server that knows no supporters tells nothing', (): void => {
  assert.deepEqual(told([{ type: 'welcome', you: 'c1', chat: [] }]), []);
});

void test('a look brings the mark of its player only when there is one', (): void => {
  const look = { type: 'look', id: 'h1', name: 'Wren', hero: null, worn: {} } as const;
  assert.deepEqual(told([{ type: 'welcome', you: 'c1', chat: [] }, { ...look, supporter: WARDEN }, look]), [{ ...look, supporter: WARDEN }, look]);
});
