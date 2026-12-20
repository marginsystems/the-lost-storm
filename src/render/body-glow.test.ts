import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Color } from 'three';
import { createBodyGlow, type BodyGlow } from './body-glow.ts';

interface Painted {
  flash: number;
  hover: number;
  readonly tint: Color;
}

function painted(): { readonly seen: Painted; readonly glow: BodyGlow } {
  const seen: Painted = { flash: 0, hover: 0, tint: new Color() };
  const glow: BodyGlow = createBodyGlow({
    setFlash(color: Color, amount: number): void {
      seen.tint.copy(color);
      seen.flash = amount;
    },
    setHover(_color: Color, amount: number): void {
      seen.hover = amount;
    },
  }, 0xffffff);
  return { seen, glow };
}

void test('a hit flashes in its own colour, squashes the body and fades out', () => {
  const { seen, glow } = painted();
  glow.hit(new Color(0xff0000), 1);
  assert.ok(glow.step(0.02, false) > 0);
  glow.paint(0.02, false, 0);
  const first: number = seen.flash;
  assert.ok(first > 0);
  assert.deepEqual(seen.tint.toArray(), [1, 0, 0]);
  for (let frame: number = 0; frame < 60; frame += 1) glow.step(0.02, false);
  glow.paint(0.02, false, 0);
  assert.equal(seen.flash, 0);
});

void test('a body returned to the pool keeps no squash from its last hit', () => {
  const { glow } = painted();
  glow.hit(new Color(0xffffff), 1);
  glow.unpunch();
  assert.equal(glow.step(0.02, false), 0);
});

void test('the hover light eases in and never shows on a dead body', () => {
  const { seen, glow } = painted();
  glow.hover(true);
  glow.paint(0.016, true, 0);
  const dead: number = seen.hover;
  glow.paint(0.016, false, 0);
  const alive: number = seen.hover;
  assert.equal(dead, 0);
  assert.ok(alive > 0 && alive < 1);
});
