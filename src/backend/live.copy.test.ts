import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { must } from '../../test/support.ts';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import { frameFor, freshSent } from '../../sim/copy/frame.ts';
import { copyEnterFrame } from '../../sim/copy/protocol.ts';
import type { World } from '../../sim/world/types.ts';
import { createLive } from './live.ts';
import { inviteWayfarer } from '../hideout/wayfarer-trip.ts';
import type { Live, LiveEvent, SocketHandlers, Stand } from './live.ts';

interface Opened {
  readonly live: Live;
  readonly sent: unknown[];
  readonly events: LiveEvent[];
  readonly handlers: SocketHandlers;
}

const ROAD: Stand = { zone: 'under_hall', x: 20, z: 18, facing: 0 };

function opened(): Opened {
  const clock = createFakeClock();
  const sent: unknown[] = [];
  const events: LiveEvent[] = [];
  const sockets: SocketHandlers[] = [];
  const live: Live = createLive({
    serverUrl: 'http://localhost:8787',
    open: (_url: string, given: SocketHandlers) => {
      sockets.push(given);
      return {
        send: (text: string): boolean => {
          sent.push(JSON.parse(text));
          return true;
        },
        close: (): void => undefined,
      };
    },
    token: (): string | null => 'secret-token',
    clock: clock.read,
    timers: createFakeTimers(clock).timers,
    random: (): number => 1,
  });
  live.subscribe((event: LiveEvent): void => {
    events.push(event);
  });
  live.update(ROAD);
  const handlers: SocketHandlers = must(sockets[0], 'a socket was opened');
  handlers.open();
  return { live, sent, events, handlers };
}

void test('copy frames go out only to a server whose welcome says it hosts copies', (): void => {
  const older: Opened = opened();
  older.handlers.message(JSON.stringify({ type: 'welcome', you: 'c1', chat: [], party: 1 }));
  assert.equal(older.live.canCopy(), false);
  assert.equal(older.live.copy(copyEnterFrame()), false);
  const newer: Opened = opened();
  assert.equal(newer.live.canCopy(), false);
  newer.handlers.message(JSON.stringify({ type: 'welcome', you: 'c1', chat: [], party: 1, copy: 1 }));
  assert.equal(newer.live.canCopy(), true);
  assert.equal(newer.live.copy(copyEnterFrame()), true);
  assert.deepEqual(newer.sent[newer.sent.length - 1], { type: 'copy_enter' });
  newer.handlers.closed(1006);
  assert.equal(newer.live.canCopy(), false);
});

void test('what the copy sends reaches listeners as copy events', (): void => {
  const world: World = worldIn(loadContent(), 'under_hall', 3);
  const o: Opened = opened();
  o.handlers.message(JSON.stringify({ type: 'welcome', you: 'c1', chat: [], copy: 1 }));
  o.handlers.message(JSON.stringify({ type: 'copy_enter', zone: 'under_hall', hero: world.player.id }));
  o.handlers.message(JSON.stringify({ type: 'copy_frame', frame: frameFor(world, world.player.id, freshSent()), events: [] }));
  o.handlers.message(JSON.stringify({ type: 'copy_left', reason: 'closed' }));
  const copies: string[] = o.events.flatMap((event: LiveEvent): string[] => (event.type === 'copy' ? [event.frame.type] : []));
  assert.deepEqual(copies, ['copy_enter', 'copy_frame', 'copy_left']);
});

void test('a lost connection to a companion-capable server gives a retryable invitation result', (): void => {
  const o: Opened = opened();
  assert.equal(inviteWayfarer(o.live), 'unsent');
  o.handlers.message(JSON.stringify({ type: 'welcome', you: 'c1', chat: [], party: 1, wayfarer: 1 }));
  assert.equal(inviteWayfarer(o.live), 'sent');
  o.handlers.closed(1006);
  assert.equal(inviteWayfarer(o.live), 'unsent');
  const old: Opened = opened();
  old.handlers.message(JSON.stringify({ type: 'welcome', you: 'c2', chat: [], party: 1 }));
  assert.equal(inviteWayfarer(old.live), 'unavailable');
});
