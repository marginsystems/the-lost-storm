import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { latency } from './regional.ts';

void test('route samples penalize jitter without choosing by one spike', (): void => {
  assert.equal(latency([40, 42, 38]), 41);
  assert.equal(latency([40, 38, 100, 41, 39]), 55);
});

import { REGIONAL, regionalSocket } from './regional.ts';
import type { Channel } from './regional.ts';
import type { LiveSocket } from './live.ts';

class Socket extends EventTarget implements Channel {
  override addEventListener<K extends keyof WebSocketEventMap>(type: K, listener: (event: WebSocketEventMap[K]) => void): void;
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void;
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    super.addEventListener(type, listener);
  }
  readonly sent: string[] = [];
  readonly bufferedAmount = 0;
  readyState: number = WebSocket.OPEN;
  send(text: string): void { this.sent.push(text); }
  close(): void { this.readyState = WebSocket.CLOSED; }
  receive(data: unknown): void { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) })); }
}

void test('only bound combat traffic takes the regional route, including frames arriving before admission', (): void => {
  const main: Socket = new Socket();
  const edge: Socket = new Socket();
  const received: unknown[] = [];
  let attempts: number = 0;
  const connection: LiveSocket = regionalSocket(main, {
    open: (): void => undefined,
    closed: (): void => undefined,
    message: (data: unknown): void => { received.push(data); },
  }, (): Channel => { attempts += 1; return edge; }, (): number => 1, createFakeTimers(createFakeClock()).timers);
  main.receive({ type: 'welcome', regional: 'wss://example.test/play' });
  main.receive({ type: 'party_state', members: [1] });
  assert.equal(attempts, 0);
  main.receive({ type: 'party_state', members: [1, 2] });
  assert.equal(attempts, 1);
  const frame: string = JSON.stringify({ type: 'copy_frame', route: 'ok' });
  edge.receive({ type: 'copy_frame', route: 'old' });
  edge.receive({ type: 'copy_frame', route: 'ok' });
  assert.equal(received.length, 3);
  main.receive({ type: 'copy_enter', route: 'ok' });
  assert.equal(received.length, 5);
  assert.equal(received.at(-1), frame);
  const command: string = JSON.stringify({ type: 'copy_command', seq: 1 });
  connection.send(command);
  connection.send('{"type":"copy_leave"}');
  assert.deepEqual(edge.sent, [command]);
  assert.deepEqual(main.sent, ['{"type":"copy_leave"}']);
  edge.dispatchEvent(new Event('close'));
  assert.equal(main.sent.at(-1), '{"type":"region_reset"}');
  assert.equal(connection.send(command), false);
  main.receive({ type: 'copy_enter' });
  connection.send(command);
  assert.equal(main.sent.at(-1), command);
  assert.equal(main.readyState, WebSocket.OPEN);
  connection.close();
});

void test('pre-entry overflow requests a complete snapshot and rejects a late regional admission', (): void => {
  const main: Socket = new Socket();
  const edge: Socket = new Socket();
  const frames: unknown[] = [];
  const connection: LiveSocket = regionalSocket(main, {
    open: (): void => undefined,
    closed: (): void => undefined,
    message: (data: unknown): void => { frames.push(data); },
  }, (): Channel => edge, (): number => 1, createFakeTimers(createFakeClock()).timers);
  main.receive({ type: 'welcome', regional: 'wss://example.test/play' });
  main.receive({ type: 'party_state', members: [1, 2] });
  for (let index: number = 0; index < 61; index += 1) edge.receive({ type: 'copy_frame', route: 'late' });
  main.receive({ type: 'copy_enter', route: 'late' });
  assert.equal(frames.length, 2);
  assert.deepEqual(main.sent.map((text: string): unknown => JSON.parse(text)), [{ type: 'region', ticket: REGIONAL.noTicket, ny: 0, sg: 0 }, { type: 'region_reset' }]);
  main.receive({ type: 'copy_enter' });
  main.receive({ type: 'copy_frame', ack: 0 });
  assert.equal(frames.length, 4);
  connection.close();
});
