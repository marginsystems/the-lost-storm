import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { BodyGlow } from './body-glow.ts';
import { createBodyGlow } from './body-glow.ts';

const WHITE: Color = new Color(0xffffff);

interface Painted {
  flash: number;
  from: ReadonlyVec2 | null;
}

function painted(): { readonly seen: Painted; readonly glow: BodyGlow } {
  const seen: Painted = { flash: 0, from: null };
  const glow: BodyGlow = createBodyGlow(
    {
      setFlash(_color: Color, amount: number, from: ReadonlyVec2 | null = null): void {
        seen.from = from;
        seen.flash = amount;
      },
      setHover: (): void => undefined,
    },
    0xffffff,
  );
  return { seen, glow };
}

void test('the flash comes from the side the blow came from, and a flash with no blow comes from nowhere', (): void => {
  const { seen, glow } = painted();
  glow.hit(WHITE, 1, { x: 0.6, z: -0.8 });
  glow.paint(0.02, false, 0);
  assert.deepEqual(seen.from, { x: -0.6, z: 0.8 });
  glow.hit(WHITE, 1);
  glow.paint(0.02, false, 0);
  assert.equal(seen.from, null);
});

void test('a pulled body moves toward the striker and is still lit from the striker side', (): void => {
  const { seen, glow } = painted();
  glow.hit(WHITE, 1, { x: 0.6, z: -0.8, pulled: true });
  glow.paint(0.02, false, 0);
  assert.deepEqual(seen.from, { x: 0.6, z: -0.8 });
});

void test('the flash fades on real time while the body is held still by a hit-stop', (): void => {
  const { seen, glow } = painted();
  glow.hit(WHITE, 1);
  for (let frame: number = 0; frame < 7; frame += 1) glow.step(0.001, false, 1 / 60);
  glow.paint(0.001, false, 0);
  assert.equal(seen.flash, 0);
});
