import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FakeClock, FakeTimers } from '../test/backend-support.ts';
import { createFakeClock, createFakeTimers } from '../test/backend-support.ts';
import { createSceneDraw, FRAME_GATE, frameGate } from './frame-gate.ts';
import type { FrameGate, FrameState, SceneDraw } from './frame-gate.ts';
import { FRAME_LOOP, runFrames } from './frame-loop.ts';
import { RENDER_SCALE } from './render/render-scale.ts';

const PLAYING: FrameState = { playing: true, blocking: false, lost: false, menuOpen: false, hidden: false, presenting: true, covered: false, gpuQueued: 0 };

void test('the world steps while the menu is open, and the game takes no commands', (): void => {
  assert.deepEqual(frameGate({ ...PLAYING, menuOpen: true }), { collect: true, queue: false, step: true, draw: true, present: true });
});

void test('with the menu closed the world steps and takes commands', (): void => {
  assert.deepEqual(frameGate(PLAYING), { collect: true, queue: true, step: true, draw: true, present: true });
});

void test('nothing steps or collects on the lobby or when the touch input is lost', (): void => {
  assert.deepEqual(frameGate({ ...PLAYING, playing: false }), { collect: false, queue: false, step: false, draw: false, present: true });
  assert.deepEqual(frameGate({ ...PLAYING, lost: true }), { collect: false, queue: false, step: false, draw: true, present: true });
});

void test('during a zone change input is drained but nothing is queued or stepped', (): void => {
  assert.deepEqual(frameGate({ ...PLAYING, blocking: true, presenting: false }), { collect: true, queue: false, step: false, draw: false, present: false });
});

void test('the scene is not drawn behind the title or the lobby, nor while the veil fades in or the zone builds, and is drawn under the veil while the new zone settles', (): void => {
  assert.equal(frameGate({ ...PLAYING, playing: false }).draw, false);
  assert.equal(frameGate({ ...PLAYING, blocking: true, presenting: false }).draw, false);
  assert.equal(frameGate({ ...PLAYING, blocking: true, presenting: true }).draw, true);
  assert.equal(frameGate({ ...PLAYING, menuOpen: true }).draw, true);
});

void test('under the veil a new frame is drawn only while the GPU has fewer than a few frames still to finish, and visible frames pass to the scene draw decision', (): void => {
  assert.equal(frameGate({ ...PLAYING, blocking: true, gpuQueued: FRAME_GATE.queuedUnderVeil - 1 }).draw, true);
  assert.equal(frameGate({ ...PLAYING, blocking: true, gpuQueued: FRAME_GATE.queuedUnderVeil }).draw, false);
  assert.equal(frameGate({ ...PLAYING, gpuQueued: FRAME_GATE.queuedUnderVeil * 4 }).draw, true);
});

void test('the play world is neither presented nor drawn while the lobby covers it, and is again once the lobby is gone', (): void => {
  const covered: FrameState = { ...PLAYING, playing: false, covered: true };
  assert.equal(frameGate(covered).present, false);
  assert.equal(frameGate(covered).draw, false);
  assert.equal(frameGate({ ...covered, covered: false }).present, true);
  assert.equal(frameGate({ ...PLAYING, covered: false }).present, true);
});

void test('a hidden page neither steps the world, takes input nor draws, and the menu has no say in it', (): void => {
  assert.deepEqual(frameGate({ ...PLAYING, hidden: true }), { collect: false, queue: false, step: false, draw: false, present: true });
  assert.deepEqual(frameGate({ ...PLAYING, hidden: true, menuOpen: true }), { collect: false, queue: false, step: false, draw: false, present: true });
});

interface PausedPage {
  hidden: boolean;
  played: number;
}

const HIDDEN_SECONDS: number = 30;
const SHOWN_SECONDS: number = 2;
const MS_PER_SECOND: number = 1000;

async function beats(timers: FakeTimers, ms: number): Promise<void> {
  if (ms <= 0) return;
  await timers.advance(FRAME_LOOP.fallbackMs);
  await beats(timers, ms - FRAME_LOOP.fallbackMs);
}

void test('while the page is hidden the fallback frames still run but the world holds still, and it moves again once the page shows', async (): Promise<void> => {
  const clock: FakeClock = createFakeClock();
  const timers: FakeTimers = createFakeTimers(clock);
  const page: PausedPage = { hidden: false, played: 0 };
  let last: number = clock.now;
  let frames: number = 0;
  runFrames(
    (now: number): void => {
      frames += 1;
      const dt: number = (now - last) / MS_PER_SECOND;
      last = now;
      if (frameGate({ ...PLAYING, hidden: page.hidden }).step) page.played += dt;
    },
    (error: unknown): void => assert.fail(String(error)),
    { request: (): void => undefined },
    { timers: timers.timers, now: (): number => clock.now },
  );
  await beats(timers, SHOWN_SECONDS * MS_PER_SECOND);
  assert.ok(Math.abs(page.played - SHOWN_SECONDS) < 1e-9);
  page.hidden = true;
  const before: number = frames;
  await beats(timers, HIDDEN_SECONDS * MS_PER_SECOND);
  assert.ok(frames > before);
  assert.ok(Math.abs(page.played - SHOWN_SECONDS) < 1e-9);
  page.hidden = false;
  await beats(timers, SHOWN_SECONDS * MS_PER_SECOND);
  assert.ok(Math.abs(page.played - SHOWN_SECONDS * 2) < 1e-9);
});

void test('scene draws resume immediately when the GPU drains and retry if a fence sticks', (): void => {
  const draw: SceneDraw = createSceneDraw();
  const full: number = FRAME_GATE.queuedInPlay;
  const retry: number = FRAME_GATE.retryMs;
  assert.equal(draw(0, full, false), false);
  assert.equal(draw(retry - 1, full + 1, false), false);
  assert.equal(draw(retry, full, false), true);
  assert.equal(draw(retry + 1, full, false), false);
  assert.equal(draw(retry + 2, full - 1, false), true);
  assert.equal(draw(retry * 3, full, false), false);
  assert.equal(draw(retry * 4, full, false), true);
});

void test('a burst of animation callbacks cannot pile five scenes onto a busy GPU', (): void => {
  const draw: SceneDraw = createSceneDraw();
  let queued: number = 0;
  for (let now: number = 0; now < FRAME_GATE.retryMs; now += 8) {
    if (draw(now, queued, false)) queued += 1;
  }
  assert.equal(queued, 3);
  assert.equal(draw(FRAME_GATE.retryMs, queued - 1, false), true);
});

void test('Auto still reaches its existing deep pressure threshold while native drains earlier', (): void => {
  const draw: SceneDraw = createSceneDraw();
  assert.equal(draw(0, RENDER_SCALE.deepQueue - 1, false, true), true);
  assert.equal(draw(8, RENDER_SCALE.deepQueue, false, true), false);
  assert.equal(draw(16, RENDER_SCALE.deepQueue - 1, false, false), false);
  assert.equal(draw(24, RENDER_SCALE.deepQueue - 1, false, true), true);
});

void test('timer recovery leaves the first draw to the browser and preserves input and world steps', (): void => {
  const draw: SceneDraw = createSceneDraw();
  assert.equal(draw(0, 0, true), false);
  assert.equal(draw(1, 0, false), true);
  const gate: FrameGate = frameGate({ ...PLAYING, gpuQueued: FRAME_GATE.queuedInPlay });
  assert.ok(gate.step && gate.collect && gate.queue && gate.present);
});

void test('a capped frame rate cannot defer every timer draw indefinitely', (): void => {
  const draw: SceneDraw = createSceneDraw();
  assert.equal(draw(0, 0, true), false);
  assert.equal(draw(FRAME_GATE.retryMs, 0, true), true);
});
