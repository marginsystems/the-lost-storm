import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameGate } from './frame-gate.ts';
import type { FrameGate, FrameState } from './frame-gate.ts';
import { createPartingView, partingGate } from './parting-view.ts';
import type { PartingView } from './parting-view.ts';

const LEFT: FrameState = { playing: false, blocking: false, lost: false, menuOpen: false, hidden: false, presenting: true, covered: false, gpuQueued: 0 };

void test('the world a player leaves is drawn until the storm has closed over it, and not again before the next play', (): void => {
  const view: PartingView = createPartingView();
  assert.equal(view.step(true, false), false);
  assert.deepEqual([view.step(false, true), view.step(false, true)], [true, true]);
  assert.equal(view.step(false, false), false);
  assert.equal(view.step(false, true), false);
  assert.equal(view.step(true, false), false);
  assert.equal(view.step(false, true), true);
});

void test('a storm that closes over the title or the lobby draws no world', (): void => {
  const view: PartingView = createPartingView();
  assert.deepEqual([view.step(false, true), view.step(false, false), view.step(false, true)], [false, false, false]);
});

void test('a world that is left is drawn but takes no commands and does not step', (): void => {
  const gate: FrameGate = frameGate(LEFT);
  assert.equal(gate.draw, false);
  assert.deepEqual(partingGate(gate, true), { collect: false, queue: false, step: false, draw: true, present: true });
  assert.equal(partingGate(gate, false), gate);
});

void test('the lobby in front of a world that was left keeps it from being drawn', (): void => {
  assert.equal(partingGate(frameGate({ ...LEFT, covered: true }), true).draw, false);
});
