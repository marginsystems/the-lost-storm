import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FakeClock, FakeTimers } from '../test/backend-support.ts';
import { createFakeClock, createFakeTimers, settle } from '../test/backend-support.ts';
import type { BuiltZone, TransitionReport, Veil, ZoneTransition } from './transition.ts';
import { createZoneTransition, steadyFrameLimit, TRANSITION } from './transition.ts';

const BUILT: BuiltZone = { ready: Promise.resolve() };
const LIGHT_AREA_MS: number = 20;
const HEAVY_AREA_MS: number = 35;

async function drawFrames(timers: FakeTimers, transition: ZoneTransition, frames: readonly number[]): Promise<void> {
  const [next, ...rest] = frames;
  if (next === undefined) return;
  await timers.advance(next);
  transition.frame(next);
  await settle();
  await drawFrames(timers, transition, rest);
}

async function change(before: number, after: readonly number[]): Promise<TransitionReport> {
  const clock: FakeClock = createFakeClock();
  const timers: FakeTimers = createFakeTimers(clock);
  const veil: Veil = { cover: (): Promise<void> => Promise.resolve(), progress: (): void => undefined, lift: (): Promise<void> => Promise.resolve() };
  const reports: TransitionReport[] = [];
  const transition: ZoneTransition = createZoneTransition({
    veil,
    timers: timers.timers,
    now: clock.read,
    onError: (error: unknown): void => assert.fail(String(error)),
    onReport: (report: TransitionReport): void => void reports.push(report),
  });
  for (let index: number = 0; index < TRANSITION.typicalWindow; index += 1) transition.frame(before);
  transition.begin((): Promise<BuiltZone> => Promise.resolve(BUILT), null, (): void => undefined);
  await settle();
  await drawFrames(timers, transition, after);
  const [report] = reports;
  if (report === undefined) throw new Error('the change never finished');
  return report;
}

function repeated(ms: number, count: number): readonly number[] {
  return Array.from({ length: count }, (): number => ms);
}

void test('an area that runs heavier than the last one opens once it runs evenly, not after the longest wait', async (): Promise<void> => {
  const report: TransitionReport = await change(LIGHT_AREA_MS, repeated(HEAVY_AREA_MS, 120));
  assert.equal(report.settled, true);
  assert.equal(report.settleMs, HEAVY_AREA_MS * TRANSITION.steadyFrames);
  assert.equal(report.revealMs, HEAVY_AREA_MS * TRANSITION.revealFrames);
});

void test('an area that runs as well as the last one opens as soon as it did before', async (): Promise<void> => {
  const report: TransitionReport = await change(LIGHT_AREA_MS, repeated(LIGHT_AREA_MS, 40));
  assert.equal(report.settleMs, LIGHT_AREA_MS * TRANSITION.cleanFrames);
});

void test('a stall behind the cover is waited out: the count of even frames starts again after it', async (): Promise<void> => {
  const stalled: readonly number[] = [...repeated(HEAVY_AREA_MS, TRANSITION.steadyFrames - 1), 240];
  const report: TransitionReport = await change(LIGHT_AREA_MS, [...stalled, ...repeated(HEAVY_AREA_MS, 40)]);
  const stalledMs: number = stalled.reduce((sum: number, ms: number): number => sum + ms, 0);
  assert.equal(report.settled, true);
  assert.equal(report.settleMs, stalledMs + HEAVY_AREA_MS * TRANSITION.steadyFrames);
});

void test('frames count as even when a screen shows them for two or three refreshes in turn, never with a spike among them', (): void => {
  const twoOrThree: readonly number[] = [33.3, 50, 33.3, 50, 33.3, 33.3, 50, 33.3];
  assert.notEqual(steadyFrameLimit(twoOrThree), null);
  assert.equal(steadyFrameLimit([...twoOrThree.slice(1), 100]), null);
  assert.equal(steadyFrameLimit(twoOrThree.slice(1)), null);
});
