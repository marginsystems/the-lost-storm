import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers, settle } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import { createGateHost } from './host.ts';
import type { GateHost, GateWire } from './host.ts';
import type { GateOrder } from './orders.ts';

interface Rig {
  readonly host: GateHost;
  readonly did: string[];
  readonly timers: FakeTimers;
  readonly size: { width: number; height: number };
  readonly say: (said: unknown) => void;
  readonly breakDown: () => void;
}

function rig(launch: 'works' | 'throws' | 'none' = 'works'): Rig {
  const did: string[] = [];
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const size = { width: 1720, height: 967 };
  const ears = { heard: (_said: unknown): void => undefined, broke: (): void => undefined };
  const wire = (plate: string): GateWire | null => {
    if (launch === 'throws') throw new Error('no worker here');
    if (launch === 'none') return null;
    did.push(`open ${plate}`);
    return {
      send: (order: GateOrder): void => void did.push(order.kind),
      listen: (heard: (said: unknown) => void, broke: () => void): void => void Object.assign(ears, { heard, broke }),
      close: (): void => void did.push('close'),
    };
  };
  const host: GateHost = createGateHost({ timers: timers.timers, show: (live: boolean): void => void did.push(live ? 'live' : 'still'), wire, size: () => ({ ...size, ratio: 1 }) });
  return { host, did, timers, size, say: (said: unknown): void => ears.heard(said), breakDown: (): void => ears.broke() };
}

void test('a page that cannot start the live gate stays on the still picture and never waits for it', async (): Promise<void> => {
  await Promise.all((['throws', 'none'] as const).map(async (launch: 'throws' | 'none'): Promise<void> => {
    const made: Rig = rig(launch);
    made.host.start();
    assert.equal(made.host.live(), false);
    assert.equal(await made.host.heard('strained', 5000), false);
    assert.deepEqual(made.did, []);
  }));
});

void test('the live gate is shown only once it has drawn', (): void => {
  const made: Rig = rig();
  made.host.start();
  assert.equal(made.host.live(), false);
  made.say('drawn');
  assert.equal(made.host.live(), true);
  assert.deepEqual(made.did, ['open wide', 'load', 'live']);
});

void test('a gate that breaks in the middle lets go of everyone waiting on it', async (): Promise<void> => {
  await Promise.all((['failed', 'broke'] as const).map(async (end: 'failed' | 'broke'): Promise<void> => {
    const made: Rig = rig();
    made.host.start();
    made.say('drawn');
    const waiting: Promise<boolean> = made.host.heard('passed', 9000);
    if (end === 'failed') made.say('failed');
    else made.breakDown();
    assert.equal(await waiting, false);
    assert.equal(made.host.live(), false);
    assert.deepEqual(made.did.slice(-2), ['close', 'still']);
    assert.equal(made.timers.pending(), 0);
  }));
});

void test('a beat that never comes is given up on, and a heard one leaves no timer behind', async (): Promise<void> => {
  const made: Rig = rig();
  made.host.start();
  const lost: Promise<boolean> = made.host.heard('strained', 500);
  await made.timers.advance(500);
  assert.equal(await lost, false);
  const kept: Promise<boolean> = made.host.heard('strained', 500);
  made.say('strained');
  assert.equal(await kept, true);
  await settle();
  assert.equal(made.timers.pending(), 0);
});

void test('turning a phone on its side opens the gate again with the other picture', (): void => {
  const made: Rig = rig();
  made.host.start();
  made.size.height = 900;
  made.host.fit();
  Object.assign(made.size, { width: 390, height: 844 });
  made.host.fit();
  assert.deepEqual(made.did, ['open wide', 'load', 'size', 'close', 'still', 'open tall', 'load']);
});
