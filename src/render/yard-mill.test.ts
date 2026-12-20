import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stroke } from './yard-mill.ts';

void test('the 48:16 gear pair turns the crank three times backwards while the piston stays on axis', () => {
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i <= 360; i++) {
    const p = stroke(i / 360);
    assert.ok(Math.abs(p.shaft - Math.PI / 16 + 3 * p.wheel) < 1e-10);
    assert.ok(Math.abs(p.pin + 1.43 * Math.sin(p.tilt)) < 1e-10);
    const y = 3.45 + p.lift - 1.43 * Math.cos(p.tilt);
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  assert.ok(Math.abs(low - 1.71) < 1e-10);
  assert.ok(Math.abs(high - 2.33) < 1e-10);
});
