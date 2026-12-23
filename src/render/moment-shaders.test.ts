import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { DOME_FRAGMENT, DOME_VERTEX, FLOOR_FRAGMENT, FLOOR_VERTEX, MEMORY_EDGE, MEMORY_MARK } from './moment-shaders.ts';

void test('the bubble shaders never take pow of an unclamped value or smoothstep with reversed edges, so bloom never spreads a NaN', (): void => {
  for (const source of [DOME_VERTEX, DOME_FRAGMENT, FLOOR_VERTEX, FLOOR_FRAGMENT]) assert.deepEqual(unsafeGlsl(source), []);
});

void test('the checker catches the shapes that turned the screen black', (): void => {
  assert.equal(unsafeGlsl('float facing = 1.0 - abs(d);\nfloat rim = pow(facing, 3.4);').length, 1);
  assert.equal(unsafeGlsl('float pool = smoothstep(1.0, 0.55, d);').length, 1);
});

void test('a fading bubble dissolves by its colour alone, with no screen-space speckle', (): void => {
  for (const shader of [DOME_FRAGMENT, FLOOR_FRAGMENT]) {
    assert.ok(!shader.includes('gl_FragCoord'));
    assert.ok(!shader.includes('discard'));
  }
});

function mistAt(around: number, time: number, d: number): number {
  const broad: number = Math.sin(around * MEMORY_EDGE.wide + time * MEMORY_EDGE.wideDrift + d * MEMORY_EDGE.lean);
  const fine: number = Math.sin(around * MEMORY_EDGE.narrow - time * MEMORY_EDGE.narrowDrift + broad * MEMORY_EDGE.bend);
  const t: number = Math.min(1, Math.max(0, ((broad + fine + 2) / 4 - MEMORY_EDGE.from) / (MEMORY_EDGE.to - MEMORY_EDGE.from)));
  return MEMORY_EDGE.least + (1 - MEMORY_EDGE.least) * t * t * (3 - 2 * t);
}

void test('the edge of a memory is broken mist with gaps, never a closed ring, at any moment', (): void => {
  for (const time of [0, 4, 11, 37]) {
    const around: number[] = Array.from({ length: 360 }, (_, degree: number): number => mistAt((degree * Math.PI) / 180, time, 0.95));
    const faint: number = around.filter((value: number): boolean => value < 0.3).length;
    assert.ok(Math.max(...around) > 0.7, `bright somewhere at ${time}`);
    assert.ok(faint > 90 && faint < 270, `${faint} faint degrees at ${time}`);
    assert.ok(Math.abs(mistAt(-Math.PI, time, 0.95) - mistAt(Math.PI, time, 0.95)) < 1e-9);
  }
});

function armAt(around: number, time: number, d: number): number {
  const broad: number = Math.sin(around * MEMORY_EDGE.wide + time * MEMORY_EDGE.wideDrift + d * MEMORY_EDGE.lean);
  return 0.5 + 0.5 * Math.sin(around * MEMORY_MARK.arms + d * MEMORY_MARK.lean + time * MEMORY_MARK.turn + broad * MEMORY_MARK.bend);
}

void test('the place where lightning will strike gathers light inward in broken arms, never a closed ring', (): void => {
  const { pace, arms }: Readonly<Record<'pace' | 'arms', number>> = MEMORY_MARK;
  assert.ok(pace > 0);
  assert.equal(arms % 1, 0);
  for (const time of [0, 0.4, 1.1]) {
    for (const d of [0.2, 0.5, 0.8]) {
      const around: number[] = Array.from({ length: 360 }, (_, degree: number): number => armAt((degree * Math.PI) / 180, time, d));
      const dark: number = around.filter((value: number): boolean => value < MEMORY_MARK.from).length;
      assert.ok(dark > 90, `${dark} dark degrees at ${time}, ${d}`);
      assert.ok(Math.max(...around) > MEMORY_MARK.to);
    }
  }
});

void test('the edge fades slower inward than outward, and leaning on it still lights the whole edge', (): void => {
  assert.ok(MEMORY_EDGE.inward > 1);
  assert.match(FLOOR_FRAGMENT, /float push = .* \* shore \* uPressGlow;/);
});
