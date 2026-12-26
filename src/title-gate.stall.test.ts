import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers, settle } from '../test/backend-support.ts';
import { createGateHost, type GateHost, type GateSize, type GateWire } from './title-gate/host.ts';
import type { GateBeat, GateOrder } from './title-gate/orders.ts';
import { animateGate, createGateStage, createTitleGate, mistWay, TITLE_GATE, type GateMark, type GatePass, type GateStage, type TitleGate } from './title-gate.ts';

void test('mobile loads the game over the gate poster without a competing WebGL worker', (): void => {
  assert.equal(animateGate('mobile', false), false);
  assert.equal(animateGate('mobile', true), false);
  assert.equal(animateGate('desktop', false), true);
  assert.equal(animateGate('desktop', true), false);
});

function quiet(): void {}

for (const missing of ['drawn', 'strained', 'passed'] as const) {
  void test(`a gate stuck on ${missing} releases the player and worker at the first deadline`, async (): Promise<void> => {
    const timers = createFakeTimers(createFakeClock());
    const events: string[] = [];
    const marks: Set<GateMark> = new Set();
    let say: (beat: GateBeat) => void = quiet;
    const host: GateHost = createGateHost({
      timers: timers.timers,
      size: (): GateSize & { readonly ratio: number } => ({ width: 390, height: 844, ratio: 3 }),
      show: (): void => undefined,
      wire: (): GateWire => ({
        send: (order: GateOrder): void => void events.push(order.kind),
        listen: (heard: (beat: unknown) => void): void => { say = heard; },
        close: (): void => void events.push('stopped'),
      }),
    });
    host.start();
    const gate: TitleGate = createTitleGate({
      live: (): boolean => host.live(),
      pending: (): boolean => host.pending(),
      stop: (): void => host.stop(),
      send: (order: GateOrder): void => host.send(order),
      heard: (beat: GateBeat, withinMs: number): Promise<boolean> => host.heard(beat, withinMs),
      mark: (mark: GateMark, on: boolean): void => { if (on) marks.add(mark); else marks.delete(mark); },
      stand: (): Promise<void> => Promise.resolve(),
      left: (): boolean => events.includes('playing'),
    });
    if (missing !== 'drawn') say('drawn');
    const trip: Promise<void> = gate.through(async (pass: GatePass): Promise<void> => {
      await pass.opened;
      await pass.cross((): void => void events.push('crossed'));
      assert.equal(pass.drawn, false);
      assert.equal(marks.has('clear'), false);
      events.push('playing');
      await pass.clear();
    }, mistWay('#123456'));
    if (missing === 'passed') {
      say('strained');
      await settle();
      say('passing');
    }
    const timeout: number = missing === 'drawn' ? TITLE_GATE.firstFrameWithinMs : missing === 'strained' ? TITLE_GATE.strainWithinMs : TITLE_GATE.passWithinMs;
    await timers.advance(timeout);
    await trip;
    say(missing);
    assert.equal(host.live(), false);
    assert.equal(host.pending(), false);
    assert.equal(events.filter((event: string): boolean => event === 'crossed').length, 1);
    assert.ok(events.includes('stopped'));
    assert.equal(events.at(-1), 'playing');
    assert.equal(marks.has('misty'), false);
    assert.equal(timers.pending(), 0);
  });
}

void test('a fully transparent gate can release its graphics immediately and still return', (): void => {
  const timers = createFakeTimers(createFakeClock());
  const hidden: boolean[] = [];
  const stage: GateStage = createGateStage({ timers: timers.timers, put: (away: boolean): void => void hidden.push(away) });
  stage.left();
  stage.left(true);
  assert.deepEqual(hidden, [true]);
  assert.equal(timers.pending(), 0);
  stage.returned();
  assert.deepEqual(hidden, [true, false]);
});
