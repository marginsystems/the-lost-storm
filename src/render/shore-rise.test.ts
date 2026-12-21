import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShorePlace } from './shore-place.ts';
import { SHORE_PLACE } from './shore-place.ts';
import type { ShoreRise } from './shore-rise.ts';
import { createShoreRise, SHORE_RISE, stepShoreRise, sunkBy } from './shore-rise.ts';

const RUN = { dt: 1 / 60, seconds: 3, largestStep: 0.04, half: 0.5, soon: 0.8, largestDrop: 0.06, leaves: 1 } as const;

const HERE: ShorePlace = { at: { x: 4, z: 9 }, facing: { x: 1, z: 0 } };
const ELSEWHERE: ShorePlace = { at: { x: -30, z: 9 }, facing: { x: -1, z: 0 } };

void test('a shore that is there on arrival stands at once', (): void => {
  const rise: ShoreRise = createShoreRise();
  assert.equal(stepShoreRise(rise, HERE, RUN.dt), 1);
  assert.equal(sunkBy(rise.share), 0);
});

void test('a shore that rises in front of the hero starts under the ground and comes up without a jump', (): void => {
  const rise: ShoreRise = createShoreRise();
  assert.equal(stepShoreRise(rise, null, RUN.dt), 0);
  assert.equal(sunkBy(rise.share), -SHORE_RISE.sunk);
  let last: number = 0;
  let halfway: number = 0;
  for (let time: number = 0; time < RUN.seconds; time += RUN.dt) {
    const share: number = stepShoreRise(rise, HERE, RUN.dt);
    assert.ok(share >= last && share - last < RUN.largestStep, `jumped by ${String(share - last)}`);
    if (last < RUN.half && share >= RUN.half) halfway = time;
    last = share;
  }
  assert.equal(last, 1);
  assert.ok(halfway > 0 && halfway < RUN.soon);
});

void test('a slow frame never sends the shore past its place', (): void => {
  const rise: ShoreRise = createShoreRise();
  stepShoreRise(rise, null, RUN.dt);
  for (let step: number = 0; step < 6; step += 1) assert.ok(stepShoreRise(rise, HERE, RUN.half) <= 1);
});

void test('a shore set down somewhere else sinks where it stood, then rises in its new place, with no jump', (): void => {
  const rise: ShoreRise = createShoreRise();
  stepShoreRise(rise, HERE, RUN.dt);
  let last: number = 1;
  let turned: number = 0;
  for (let time: number = 0; time < RUN.seconds * 2; time += RUN.dt) {
    const before: ShorePlace | null = rise.place;
    const share: number = stepShoreRise(rise, ELSEWHERE, RUN.dt);
    if (before === HERE && rise.place === ELSEWHERE) {
      turned = time;
      assert.ok(last <= SHORE_PLACE.gone);
    }
    assert.ok(Math.abs(share - last) < RUN.largestDrop, `jumped by ${String(share - last)}`);
    last = share;
  }
  assert.ok(turned > 0 && turned < RUN.leaves);
  assert.equal(last, 1);
});

void test('a shore that goes away sinks before it is gone', (): void => {
  const rise: ShoreRise = createShoreRise();
  stepShoreRise(rise, HERE, RUN.dt);
  assert.ok(stepShoreRise(rise, null, RUN.dt) > RUN.half);
  assert.equal(rise.place, HERE);
  for (let time: number = 0; time < RUN.leaves; time += RUN.dt) stepShoreRise(rise, null, RUN.dt);
  assert.equal(rise.place, null);
  assert.equal(rise.share, 0);
});
