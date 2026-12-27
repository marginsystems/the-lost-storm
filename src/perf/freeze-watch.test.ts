import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVENTS_PROTOCOL, PLAYER_EVENT_KINDS } from '../backend/api.ts';
import type { PlayerEventBody } from '../backend/api.ts';
import { blame, createFreezeWatch, FREEZE_WATCH, usualFrame } from './freeze-watch.ts';
import type { Blame, FreezeWatch, LongFrame } from './freeze-watch.ts';

const FRAME: number = 16;
const WARM_FRAMES: number = 40;

interface Bench {
  readonly watch: FreezeWatch;
  readonly sent: PlayerEventBody[];
  now: number;
}

function bench(explains: boolean = true): Bench {
  const sent: PlayerEventBody[] = [];
  const watch: FreezeWatch = createFreezeWatch({
    explains,
    zone: (): string => 'lava_depths',
    monsters: (): number => 24,
    during: (): string => 'boss',
    clock: (): number => 5000.4,
    report: (event: PlayerEventBody): void => void sent.push(event),
  });
  return { watch, sent, now: 0 };
}

function play(at: Bench, frames: number, ms: number = FRAME): void {
  for (let index: number = 0; index < frames; index += 1) {
    at.now += ms;
    at.watch.frame(at.now, true);
  }
}

function longFrame(start: number, end: number, scriptMs: number, busyMs: number = end - start): LongFrame {
  return { start, end, busyMs, scriptMs, longestMs: scriptMs, longest: 'FrameRequestCallback step' };
}

void test('a freeze is reported once its long frame has had time to arrive, with what the machine usually does', (): void => {
  const at: Bench = bench();
  play(at, WARM_FRAMES);
  const from: number = at.now;
  play(at, 1, 400);
  assert.equal(at.sent.length, 0);
  at.watch.longFrame(longFrame(from, from + 390, 350));
  play(at, Math.ceil(FREEZE_WATCH.settleMs / FRAME));
  assert.deepEqual(at.sent, [
    { kind: 'freeze', at: 5000, zone: 'lava_depths', fields: { ms: 400, usual_ms: 16, busy: 'script', script_ms: 350, what: 'FrameRequestCallback step', during: 'boss', monsters: 24, skipped: 0 } },
  ]);
});

void test('a gap outside script work preserves the queue and callback timing on both sides', (): void => {
  const at: Bench = bench();
  play(at, WARM_FRAMES);
  const from: number = at.now + FRAME;
  const to: number = from + 200;
  at.watch.frame(from, true, { now: from, began: from + 3, gpuQueued: 3, firstFallback: false });
  at.watch.worked(2.4, false);
  at.watch.frame(to, true, { now: to, began: to, gpuQueued: 1, firstFallback: true });
  at.watch.worked(45, true);
  at.watch.longFrame(longFrame(from, to, 11, 0));
  at.watch.hidden();
  const fields = at.sent[0]?.fields;
  assert.equal(fields?.['busy'], 'outside');
  assert.equal(fields['what'], 'prev 2ms skip q3>1 lag 3>0ms timer FrameRequestCallback step');
  assert.equal(fields['ms'], 200);
});

void test('a report fits what the server accepts', (): void => {
  const at: Bench = bench();
  play(at, WARM_FRAMES);
  play(at, 1, 400);
  at.watch.hidden();
  const [event] = at.sent;
  assert.ok(event !== undefined);
  assert.ok(PLAYER_EVENT_KINDS.includes(event.kind));
  assert.ok(Object.keys(event.fields).length <= EVENTS_PROTOCOL.maxFields);
});

function named(frames: readonly LongFrame[] | null): Blame {
  return blame(1000, 1400, frames);
}

void test('the blame tells our script, the browser and a busy machine apart', (): void => {
  assert.equal(named([longFrame(1000, 1390, 300)]).busy, 'script');
  assert.equal(named([longFrame(1000, 1390, 20)]).busy, 'browser');
  assert.equal(named([]).busy, 'outside');
  assert.equal(named([longFrame(1000, 1390, 0, 0)]).busy, 'outside');
  assert.equal(named([longFrame(200, 900, 600)]).busy, 'outside');
  assert.deepEqual(named(null), { busy: 'unknown', scriptMs: FREEZE_WATCH.unknown, what: '' });
});

void test('a browser that cannot explain long frames says unknown', (): void => {
  const at: Bench = bench(false);
  play(at, WARM_FRAMES);
  play(at, 1, 400);
  at.watch.hidden();
  assert.equal(at.sent[0]?.fields['busy'], 'unknown');
});

void test('a machine that is always slow is not reported frame after frame', (): void => {
  const at: Bench = bench();
  play(at, WARM_FRAMES, 160);
  play(at, WARM_FRAMES, 200);
  assert.equal(at.sent.length, 0);
});

void test('a slow frame is not called a freeze before the usual frame is known', (): void => {
  const at: Bench = bench();
  play(at, FREEZE_WATCH.leastFrames - 1);
  play(at, 1, 400);
  at.watch.hidden();
  assert.equal(at.sent.length, 0);
  play(at, FREEZE_WATCH.leastFrames);
  play(at, 1, 400);
  at.watch.hidden();
  assert.equal(at.sent.length, 1);
  assert.equal(at.sent[0]?.fields['usual_ms'], FRAME);
});

void test('time away from the game is not a freeze', (): void => {
  const at: Bench = bench();
  play(at, WARM_FRAMES);
  at.watch.hidden();
  play(at, 1, 900);
  play(at, WARM_FRAMES);
  at.watch.frame(at.now + FRAME, false);
  play(at, 1, 900);
  play(at, 1, FREEZE_WATCH.asleepMs);
  play(at, WARM_FRAMES * 3);
  assert.equal(at.sent.length, 0);
});

void test('freezes close together are counted, and a page stops after its share', (): void => {
  const at: Bench = bench();
  play(at, WARM_FRAMES);
  play(at, 1, 400);
  play(at, 10);
  play(at, 1, 400);
  play(at, Math.ceil(FREEZE_WATCH.spacingMs / FRAME));
  play(at, 1, 400);
  play(at, WARM_FRAMES * 3);
  assert.deepEqual(at.sent.map((event: PlayerEventBody): unknown => event.fields['skipped']), [0, 1]);
  for (let index: number = 0; index < FREEZE_WATCH.perPage * 2; index += 1) {
    play(at, 1, 400);
    play(at, Math.ceil(FREEZE_WATCH.spacingMs / FRAME));
  }
  assert.equal(at.sent.length, FREEZE_WATCH.perPage);
});

void test('the usual frame is the middle one', (): void => {
  assert.equal(usualFrame([]), 0);
  assert.equal(usualFrame([16, 400, 17]), 17);
});
