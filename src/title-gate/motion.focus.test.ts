import assert from 'node:assert/strict';
import { test } from 'node:test';
import { focusedWindow, gateView, type GateWindow } from './frame.ts';
import { fillFlash, filledTo, fillStep, gateFocus, type GateFill } from './motion.ts';

void test('a queued load reaches its last rune before the bars land, independent of refresh rate', (): void => {
  const levels: number[] = [];
  for (const rate of [30, 60, 120]) {
    let fill: GateFill = filledTo(0);
    for (let tick: number = 1; tick <= rate; tick += 1) {
      fill = fillStep(fill, 1, tick / rate, 1 / rate);
      if (tick === rate / 2) levels.push(fill.level);
      if (fill.fullAt === tick / rate) assert.equal(fillFlash(fill, tick / rate), 0);
    }
    assert.ok(fill.fullAt !== null && fill.fullAt > 0 && fill.fullAt < 0.68);
    assert.ok(fillFlash(fill, fill.fullAt + 0.1) > 0.99);
  }
  assert.ok(Math.max(...levels) - Math.min(...levels) < 1e-8);
});

void test('the lock draws the eye in gently, holds its framing while waiting, then gives way to the walk', (): void => {
  assert.equal(gateFocus(null, null), 1);
  assert.equal(gateFocus(0, null), 1);
  const held: number = gateFocus(1.06, null);
  assert.ok(held > 1 && held < 1.05);
  assert.equal(gateFocus(10, 0), held);
  assert.ok(gateFocus(10, 0.4) < held);
  assert.equal(gateFocus(10, 1), 1);
  for (const [width, height] of [[1920, 1080], [390, 844], [844, 390]] as const) {
    const view: GateWindow = gateView(width, height).window;
    const seen: GateWindow = focusedWindow(view, held);
    assert.ok(seen.left > view.left && seen.right < view.right && seen.high < view.high && seen.low > view.low);
    assert.equal(seen.left + seen.right, 0);
    assert.ok(Math.abs(seen.high + seen.low - view.high - view.low) < 1e-8);
  }
  assert.equal(gateView(701, 1000, 'tall').name, 'tall');
});
