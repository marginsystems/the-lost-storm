import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlightMorph, MorphLook } from './flight-morph.ts';
import { createFlightMorph, FLIGHT_MORPH, morphLook, stepFlightMorph } from './flight-morph.ts';

const FRAME: number = 1 / 60;

function run(morph: FlightMorph, flying: boolean, seconds: number): void {
  for (let left: number = seconds; left > 1e-9; left -= FRAME) stepFlightMorph(morph, flying, Math.min(FRAME, left));
}

function seeded(seed: number): () => number {
  let state: number = seed;
  return (): number => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

void test('a hero at rest shows only the body, cool, at full size', (): void => {
  const look: MorphLook = morphLook(createFlightMorph().shift);
  assert.deepEqual(look, { heat: 0, body: 1, bodyShown: true, birdShown: false, form: 0, ember: 0, unfold: 0, lift: 0 });
});

void test('take-off heats the body, collapses it and forms the phoenix within the span', (): void => {
  const morph: FlightMorph = createFlightMorph();
  run(morph, true, FLIGHT_MORPH.span * 0.3);
  const early: MorphLook = morphLook(morph.shift);
  assert.ok(early.heat > 0.5);
  assert.ok(early.bodyShown && early.body > 0.95);
  assert.ok(early.birdShown && early.form > 0 && early.form < 0.5);
  run(morph, true, FLIGHT_MORPH.span);
  const flown: MorphLook = morphLook(morph.shift);
  assert.equal(morph.shift, 1);
  assert.equal(flown.bodyShown, false);
  assert.equal(flown.form, 1);
  assert.equal(flown.unfold, 1);
  assert.equal(flown.lift, 1);
});

void test('landing runs the same path back and ends on a cool, whole body with no bird', (): void => {
  const morph: FlightMorph = { shift: 1 };
  run(morph, false, FLIGHT_MORPH.span * 0.5);
  const midway: MorphLook = morphLook(morph.shift);
  assert.ok(midway.birdShown && midway.bodyShown);
  assert.ok(midway.body < 1 && midway.heat > 1);
  run(morph, false, FLIGHT_MORPH.span);
  assert.deepEqual(morphLook(morph.shift), morphLook(0));
});

void test('a quick release reverses from where the morph stands', (): void => {
  const morph: FlightMorph = createFlightMorph();
  run(morph, true, 3 * FRAME);
  const peak: number = morph.shift;
  stepFlightMorph(morph, false, FRAME);
  assert.ok(morph.shift < peak && morph.shift > 0);
  run(morph, false, FLIGHT_MORPH.span);
  assert.equal(morph.shift, 0);
});

void test('a hitch never moves the morph more than one capped step', (): void => {
  const morph: FlightMorph = createFlightMorph();
  stepFlightMorph(morph, true, 2);
  assert.equal(morph.shift, FLIGHT_MORPH.maxStep / FLIGHT_MORPH.span);
  stepFlightMorph(morph, true, -1);
  assert.equal(morph.shift, FLIGHT_MORPH.maxStep / FLIGHT_MORPH.span);
});

void test('no visible quantity jumps between frames under random presses and frame times', (): void => {
  const random: () => number = seeded(7);
  const morph: FlightMorph = createFlightMorph();
  let before: MorphLook = morphLook(morph.shift);
  let flying: boolean = false;
  for (let frame: number = 0; frame < 4000; frame += 1) {
    if (random() < 0.06) flying = !flying;
    const dt: number = FRAME * (0.5 + random() * 1.5);
    stepFlightMorph(morph, flying, dt);
    const after: MorphLook = morphLook(morph.shift);
    assert.ok(Math.abs(after.heat - before.heat) / FLIGHT_MORPH.heatPeak <= 0.4);
    assert.ok(Math.abs(after.body - before.body) <= 0.35);
    assert.ok(Math.abs(after.form - before.form) <= 0.2);
    assert.ok(Math.abs(after.ember - before.ember) <= 0.4);
    assert.ok(Math.abs(after.unfold - before.unfold) <= 0.35);
    assert.ok(Math.abs(after.lift - before.lift) <= 0.25);
    if (before.bodyShown !== after.bodyShown) assert.ok(Math.min(before.body, after.body) <= FLIGHT_MORPH.bodyFloor + 0.02);
    if (before.birdShown !== after.birdShown) assert.ok(Math.max(before.ember, after.ember) <= 0.3);
    before = after;
  }
});
