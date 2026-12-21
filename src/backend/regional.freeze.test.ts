import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import type { LiveSocket } from './live.ts';
import { REGIONAL, regionalSocket } from './regional.ts';
import type { Channel } from './regional.ts';

const COMMAND: string = JSON.stringify({ type: 'copy_command', seq: 1 });
const SILENCE: number = REGIONAL.watchMs * REGIONAL.silentWatches;

class Socket extends EventTarget implements Channel {
  readonly sent: string[] = [];
  readonly bufferedAmount = 0;
  readyState: number = WebSocket.OPEN;
  override addEventListener<K extends keyof WebSocketEventMap>(type: K, listener: (event: WebSocketEventMap[K]) => void): void;
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void;
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    super.addEventListener(type, listener);
  }
  send(text: string): void {
    this.sent.push(text);
  }
  close(): void {
    this.readyState = WebSocket.CLOSED;
  }
  receive(data: object): void {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) }));
  }
}

interface Rig {
  readonly main: Socket;
  readonly edge: Socket;
  readonly timers: FakeTimers;
  readonly connection: LiveSocket;
  readonly heard: string[];
  resetsTaken(): number;
}

function rig(edgeOpen: boolean): Rig {
  const main: Socket = new Socket();
  const edge: Socket = new Socket();
  if (!edgeOpen) edge.readyState = WebSocket.CONNECTING;
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const heard: string[] = [];
  const connection: LiveSocket = regionalSocket(main, {
    open: (): void => undefined,
    closed: (): void => undefined,
    message: (data: unknown): void => {
      if (typeof data === 'string') heard.push(data);
    },
  }, (): Channel => edge, (): number => 1, timers.timers);
  main.receive({ type: 'welcome', regional: 'wss://example.test/play' });
  main.receive({ type: 'party_state', members: [1, 2] });
  return {
    main,
    edge,
    timers,
    connection,
    heard,
    resetsTaken(): number {
      let reported: boolean = false;
      let taken: number = 0;
      for (const text of main.sent) {
        if (text.startsWith('{"type":"region",')) reported = true;
        else if (text === '{"type":"region_reset"}' && reported) taken += 1;
      }
      return taken;
    },
  };
}

async function wait(r: Rig, ms: number, each: () => void = (): void => undefined): Promise<void> {
  if (ms <= 0) return;
  await r.timers.advance(REGIONAL.watchMs);
  each();
  await wait(r, ms - REGIONAL.watchMs, each);
}

void test('a regional copy that sends no frames moves to the main connection, with a report that makes the server take the reset', async (): Promise<void> => {
  const r: Rig = rig(true);
  r.main.receive({ type: 'copy_enter', route: 'dead' });
  await wait(r, SILENCE - REGIONAL.watchMs);
  assert.equal(r.resetsTaken(), 0);
  await wait(r, REGIONAL.watchMs);
  assert.equal(r.resetsTaken(), 1);
  assert.equal(r.connection.send(COMMAND), false);
  r.main.receive({ type: 'copy_enter' });
  r.main.receive({ type: 'copy_frame', ack: 0 });
  assert.equal(r.heard.at(-1), '{"type":"copy_frame","ack":0}');
  assert.equal(r.connection.send(COMMAND), true);
  assert.equal(r.main.sent.at(-1), COMMAND);
  assert.equal(r.timers.pending(), 0);
});

void test('an entry that comes before the regional socket is open falls back at once, and asks again while nothing answers', async (): Promise<void> => {
  const r: Rig = rig(false);
  r.main.receive({ type: 'copy_enter', route: 'dead' });
  assert.equal(r.resetsTaken(), 1);
  await wait(r, SILENCE);
  assert.equal(r.resetsTaken(), 2);
  r.main.receive({ type: 'copy_enter' });
  await wait(r, SILENCE * 2);
  assert.equal(r.resetsTaken(), 2);
});

void test('a main connection that comes back opens its own regional socket and lets go of the one from before', (): void => {
  const edges: Socket[] = [];
  const connected = (main: Socket): void => {
    regionalSocket(main, { open: (): void => undefined, closed: (): void => undefined, message: (): void => undefined }, (): Channel => {
      const edge: Socket = new Socket();
      edges.push(edge);
      return edge;
    }, (): number => 1, createFakeTimers(createFakeClock()).timers);
    main.receive({ type: 'party_state', members: [1, 2] });
    main.receive({ type: 'welcome', regional: 'wss://example.test/play' });
  };
  const first: Socket = new Socket();
  connected(first);
  assert.deepEqual(edges.map((edge: Socket): number => edge.readyState), [WebSocket.OPEN]);
  first.readyState = WebSocket.CLOSED;
  first.dispatchEvent(new Event('close'));
  const second: Socket = new Socket();
  connected(second);
  assert.deepEqual(edges.map((edge: Socket): number => edge.readyState), [WebSocket.CLOSED, WebSocket.OPEN]);
  second.receive({ type: 'welcome', regional: 'wss://example.test/play' });
  assert.deepEqual(edges.map((edge: Socket): number => edge.readyState), [WebSocket.CLOSED, WebSocket.CLOSED, WebSocket.OPEN]);
});

void test('a copy whose frames keep coming keeps its regional route, and closing leaves no timer', async (): Promise<void> => {
  const r: Rig = rig(true);
  r.main.receive({ type: 'copy_enter', route: 'live' });
  await wait(r, SILENCE * 3, (): void => r.edge.receive({ type: 'copy_frame', route: 'live' }));
  assert.equal(r.resetsTaken(), 0);
  assert.equal(r.connection.send(COMMAND), true);
  assert.deepEqual(r.edge.sent, [COMMAND]);
  r.connection.close();
  assert.equal(r.timers.pending(), 0);
});
