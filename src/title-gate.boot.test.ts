import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers, settle, type FakeTimers } from '../test/backend-support.ts';
import { createGateHost, type GateHost, type GateWire } from './title-gate/host.ts';
import type { GateBeat, GateOrder } from './title-gate/orders.ts';
import { createTitleGate, LOBBY_WAY, mistWay, TITLE_GATE, type GateMark, type GatePass, type TitleGate } from './title-gate.ts';

interface Rig {
  readonly gate: TitleGate;
  readonly host: GateHost;
  readonly size: { width: number; height: number; readonly ratio: number };
  readonly timers: FakeTimers;
  readonly events: string[];
  readonly go: (pass: GatePass) => Promise<void>;
  readonly say: (beat: GateBeat) => void;
}

function rig(worker: boolean = true): Rig {
  const events: string[] = [];
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const size: Rig['size'] = { width: 1280, height: 720, ratio: 1 };
  let hear: ((message: unknown) => void) | undefined;
  const host: GateHost = createGateHost({
    timers: timers.timers,
    size: (): Rig['size'] => size,
    show: (): void => undefined,
    wire: (): GateWire | null => worker ? {
      send: (order: GateOrder): void => void events.push(order.kind),
      listen(next: (message: unknown) => void): void {
        hear = next;
      },
      close: (): void => undefined,
    } : null,
  });
  host.start();
  let gone: boolean = false;
  const gate: TitleGate = createTitleGate({
    live: (): boolean => host.live(),
    pending: (): boolean => host.pending(),
    heard: (beat: GateBeat, withinMs: number): Promise<boolean> => host.heard(beat, withinMs),
    send: (order: GateOrder): void => host.send(order),
    mark: (mark: GateMark, on: boolean): void => void events.push(on ? mark : `-${mark}`),
    stand: (): Promise<void> => Promise.resolve(),
    left: (): boolean => gone,
  });
  const go = async (pass: GatePass): Promise<void> => {
    events.push('prepare');
    await pass.opened;
    await pass.cross((): void => void events.push('approach'));
    events.push(pass.drawn ? 'live' : 'still');
    gone = true;
  };
  return { gate, host, size, timers, events, go, say: (beat: GateBeat): void => hear?.(beat) };
}

void test('a fast press prepares the lobby immediately and starts the lock once on the first live frame', async (): Promise<void> => {
  const { gate, timers, events, go, say }: Rig = rig();
  const trip: Promise<void> = gate.through(go, LOBBY_WAY);
  await gate.through(go, LOBBY_WAY);
  await timers.advance(TITLE_GATE.firstFrameWithinMs - 1);
  assert.deepEqual(events, ['load', 'opening', 'prepare']);
  say('drawn');
  await settle();
  assert.equal(events.at(-1), 'press');
  say('strained');
  await settle();
  say('passing');
  say('passed');
  await trip;
  assert.deepEqual(events.slice(3), ['press', 'clear', 'part', 'approach', 'live']);
  assert.equal(timers.pending(), 0);
});

void test('a stalled worker cannot flash a late opening over the fallback', async (): Promise<void> => {
  const { gate, timers, events, go, say }: Rig = rig();
  const trip: Promise<void> = gate.through(go, mistWay('#123456'));
  await timers.advance(TITLE_GATE.firstFrameWithinMs);
  await trip;
  say('drawn');
  await settle();
  assert.deepEqual(events, ['load', 'opening', 'prepare', 'approach', 'still']);
  assert.equal(timers.pending(), 0);
});

void test('a missing or failed worker lets the player through without waiting on a timer', async (): Promise<void> => {
  await Promise.all([false, true].map(async (worker: boolean): Promise<void> => {
    const { gate, timers, events, go, say }: Rig = rig(worker);
    const trip: Promise<void> = gate.through(go, LOBBY_WAY);
    if (worker) say('failed');
    await trip;
    assert.deepEqual(events.slice(-2), ['approach', 'still']);
    assert.equal(timers.pending(), 0);
  }));
});

void test('an abandoned press does not release the lock on the next attempt', async (): Promise<void> => {
  const { gate, timers, events, go, say }: Rig = rig();
  await assert.rejects(gate.through((): Promise<void> => Promise.reject(new Error('cancelled')), LOBBY_WAY));
  const trip: Promise<void> = gate.through(go, LOBBY_WAY);
  say('drawn');
  await settle();
  assert.deepEqual(events.slice(events.lastIndexOf('prepare')), ['prepare', 'press']);
  say('failed');
  await trip;
  assert.deepEqual(events.slice(-2), ['approach', 'still']);
  assert.equal(timers.pending(), 0);
});

void test('a press as the gate shuts queues one trip without interrupting the return', async (): Promise<void> => {
  const { gate, timers, events, go, say }: Rig = rig();
  say('drawn');
  const back: Promise<void> = gate.back((): void => gate.returned({ hovered: false, focused: false }));
  await settle();
  say('turned');
  await settle();
  const trip: Promise<void> = gate.through(go, LOBBY_WAY);
  await gate.through(go, LOBBY_WAY);
  assert.equal(events.at(-1), 'opening');
  assert.ok(!events.includes('press') && !events.includes('prepare'));
  say('settled');
  await back;
  await settle();
  assert.deepEqual(events.slice(-4), ['-clear', 'attend', 'press', 'prepare']);
  say('strained');
  await settle();
  say('passing');
  say('passed');
  await trip;
  assert.equal(events.at(-1), 'live');
  assert.equal(timers.pending(), 0);
});

void test('turning the phone during a crossing keeps the same worker until the mist clears', async (): Promise<void> => {
  const { gate, host, size, timers, events, say }: Rig = rig();
  say('drawn');
  const trip: Promise<void> = gate.through(async (pass: GatePass): Promise<void> => {
    await pass.opened;
    await pass.cross((): void => void events.push('approach'));
    await pass.clear();
  }, mistWay('#123456'));
  Object.assign(size, { width: 390, height: 844 });
  host.fit(gate.moving());
  assert.equal(events.at(-1), 'size');
  say('strained');
  await settle();
  say('passing');
  say('passed');
  await settle();
  assert.deepEqual(events.slice(-3), ['part', 'approach', 'thin']);
  host.fit(gate.moving());
  assert.equal(host.live(), true);
  say('settled');
  await trip;
  assert.equal(host.matchPlate(), true);
  assert.equal(host.pending(), true);
  assert.equal(host.matchPlate(), false);
  assert.equal(timers.pending(), 0);
});
