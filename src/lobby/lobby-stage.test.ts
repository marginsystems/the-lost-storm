import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOBBY_STAGE, mistShare } from './lobby-stage.ts';
import { lobbyFraming, REACH } from './lobby-framing.ts';
import { VIEWS } from './lobby-views.fixture.ts';

void test('the stage reserves clearance beyond the measured reach of all four rigs through an orbit', (): void => {
  const measured = { side: 0.311, above: 0.442, below: 0.355 } as const;
  assert.ok(REACH.side >= measured.side + 0.009);
  assert.ok(REACH.above >= measured.above + 0.018);
  assert.ok(REACH.below >= measured.below + 0.015);
});

void test('the padded wave and festival step fit between the rails and above the gesture controls', (): void => {
  const tolerance: number = 1e-6;
  for (const { width, tall, space } of Object.values(VIEWS)) {
    const frame = lobbyFraming(width, tall, space);
    const x: number = width * frame.across;
    const y: number = tall * (0.5 - frame.down);
    const span: number = tall * frame.zoom;
    const reach: number = REACH.side * span;
    assert.ok(x - reach >= space.left - tolerance && x + reach <= space.left + space.width + tolerance);
    assert.ok(y - REACH.above * span >= space.top - tolerance);
    assert.ok(y + REACH.below * span <= space.top + space.height + tolerance);
    assert.ok(span * 0.8 > Math.min(space.width, space.height) * 0.9);
  }
});

void test('insets move the camera with the stage without changing the size of the hero', (): void => {
  const { width, tall, space } = VIEWS.landscape;
  const home = lobbyFraming(width, tall, space);
  const shifted = lobbyFraming(width, tall, { ...space, left: space.left + 12, top: space.top + 6 });
  assert.equal(shifted.zoom, home.zoom);
  assert.ok(Math.abs((shifted.across - home.across) * width - 12) < 0.001);
  assert.ok(Math.abs((home.down - shifted.down) * tall - 6) < 0.001);
});

void test('a mist layer is thick near the ground, gone at its top and sides, and broken into wisps', (): void => {
  assert.equal(mistShare(0.5, 1, 1), 0);
  assert.equal(mistShare(0, 0.3, 1), 0);
  assert.equal(mistShare(1, 0.3, 1), 0);
  assert.equal(mistShare(0.5, 0.3, 0.2), 0);
  assert.ok(mistShare(0.5, 0.2, 1) > mistShare(0.5, 0.7, 1));
  assert.ok(mistShare(0.5, 0.2, 1) > mistShare(0.5, 0.2, 0.5));
  assert.ok(LOBBY_STAGE.mistDepths.some((depth: number): boolean => depth > 0) && LOBBY_STAGE.mistDepths.some((depth: number): boolean => depth < -6));
});
