import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_EYE, GATE_WINDOWS, gateLens, gateView, pictureSpot } from './frame.ts';
import type { GateView } from './frame.ts';

function onScreen(view: GateView, x: number, y: number, z: number): readonly [number, number] {
  const lens: Float32Array = gateLens(view.window);
  const from: readonly number[] = [x, y - GATE_EYE.y, z - GATE_EYE.z, 1];
  const row = (index: number): number => from.reduce((sum: number, part: number, column: number): number => sum + part * (lens[column * 4 + index] ?? 0), 0);
  return [row(0) / row(3), row(1) / row(3)];
}

void test('a wide page looks through the wide window and a phone through the tall one', (): void => {
  assert.equal(gateView(1720, 967).name, 'wide');
  assert.equal(gateView(768, 1024).name, 'wide');
  assert.equal(gateView(390, 844).name, 'tall');
});

void test('the view always covers the page from inside the picture', (): void => {
  for (const [width, height] of [[1720, 967], [1720, 700], [2560, 1080], [1024, 768], [768, 1024], [390, 844], [320, 568], [430, 932]] as const) {
    const { name, window } = gateView(width, height);
    const whole = GATE_WINDOWS[name];
    assert.ok(window.left >= whole.left - 1e-9 && window.right <= whole.right + 1e-9 && window.low >= whole.low - 1e-9 && window.high <= whole.high + 1e-9, `${width}x${height}`);
    assert.ok(Math.abs((window.right - window.left) / (window.high - window.low) - width / height) < 1e-9);
    assert.ok(window.right > 3.6 && window.high > 7, `${width}x${height} shows the whole gate`);
  }
});

void test('from the resting eye the lens lands every point where the still picture has it', (): void => {
  const view: GateView = { name: 'wide', window: GATE_WINDOWS.wide };
  for (const [x, y, z] of [[0, 1.2, 3.17], [3.5, 1.2, 0], [-3.98, -1.74, 1.42], [7.3, -1.2, 9], [2, -9, -0.8]] as const) {
    const [across, up] = onScreen(view, x, y, z);
    const [left, low] = pictureSpot(view.window, x, y, z);
    assert.ok(Math.abs(across * 0.5 + 0.5 - left) < 1e-5 && Math.abs(up * 0.5 + 0.5 - low) < 1e-5);
  }
});
