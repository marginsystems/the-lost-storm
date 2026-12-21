import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActorPose } from './actor-pose.ts';
import { strideSample } from './stride-sample.ts';

function pose(x: number): ActorPose {
  return { pos: { x, z: 0 }, facing: 0, motion: 'stride', gait: 2, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
}

void test('stride sampling carries motion through duplicate ticks and follows distance across uneven steps', (): void => {
  const sample = strideSample();
  sample(pose(0), 0, true);
  let x: number = 0;
  for (const tick of [0.03, 0.03, 0.07, 0.07, 0.11]) {
    const frame: ActorPose = sample(pose(tick), 1 / 60, true);
    assert.ok(frame.pos.x > x && frame.pos.x < tick);
    assert.ok(Math.abs(frame.gait / 60 - (frame.pos.x - x)) < 1e-8);
    x = frame.pos.x;
  }
  assert.equal(sample(pose(5), 1 / 60, true).pos.x, 5);
  assert.equal(sample(pose(5.2), 1 / 60, false).pos.x, 5.2);
});

for (const rate of [30, 60, 120]) {
  void test(`release the running offset smoothly before contact at ${rate} fps`, (): void => {
    const dt: number = 1 / rate;
    const sample = strideSample();
    let x: number = 0;
    for (let i: number = 0; i <= rate; i++) x = sample(pose(7.2 * i * dt), dt, true, true).pos.x;
    assert.ok(7.2 - x > 0.2);
    let previous: number = 7.2 * dt;
    for (let i: number = 1; i <= rate / 5; i++) {
      const at: number = sample(pose(7.2), dt, false, false, 0.2).pos.x;
      assert.ok(at >= x && at - x <= previous + 1e-8);
      if (i === 1) assert.ok(at < 7.2);
      if (i * dt >= 0.066) assert.equal(at, 7.2);
      previous = at - x;
      x = at;
    }
  });
}

void test('short windups, teleports and recalls have no lingering offset', (): void => {
  for (const [end, span] of [[0.1, 0.01], [3, 0.2], [0.2, 0]] as const) {
    const sample = strideSample();
    sample(pose(0), 0, true, true);
    sample(pose(0.1), 0.02, true, true);
    assert.equal(sample(pose(end), 0.02, false, false, span).pos.x, end);
    assert.equal(sample(pose(end), 0.02, true, true).pos.x, end);
  }
});

void test('the last plant eases away without coasting past the goal or delaying a restart', (): void => {
  const sample = strideSample();
  sample(pose(0), 0, true, true);
  sample(pose(0.1), 0.02, true, true);
  let last: number = 1;
  for (let i: number = 0; i < 12; i++) {
    const at = sample({ ...pose(0.1), gait: 0, motion: 'still' }, 0.02, true, true);
    const weight: number = at.plant ?? 0;
    if (i === 2) assert.ok(weight > 0.7);
    assert.ok(weight <= last && at.pos.x <= 0.1);
    last = weight;
  }
  assert.equal(last, 0);
  const step: ActorPose = sample(pose(0), 0.02, true, true);
  assert.equal(step.plant, undefined);
  assert.ok(step.pos.x < 0.1);
});
