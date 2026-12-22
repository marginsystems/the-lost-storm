import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActorPose } from './actor-pose.ts';
import { strideSample } from './stride-sample.ts';

const DT: number = 1 / 60;
const SPEED: number = 5.1;

function pose(x: number): ActorPose {
  return { pos: { x, z: 0 }, facing: 0, motion: 'stride', gait: SPEED, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
}

void test('a paused frame in the middle of a run holds the drawn place, and the run goes on from there', (): void => {
  const sample = strideSample();
  let at: number = 0;
  let drawn: number = 0;
  for (let frame: number = 0; frame <= 30; frame += 1) {
    at = SPEED * DT * frame;
    drawn = sample(pose(at), DT, true, true).pos.x;
  }
  assert.ok(at - drawn > 0.1);
  for (let frame: number = 0; frame < 5; frame += 1) assert.equal(sample(pose(at), 0, true, true).pos.x, drawn);
  const next: number = sample(pose(at + SPEED * DT), DT, true, true).pos.x;
  assert.ok(next > drawn && next - drawn < SPEED * DT * 1.2);
});

void test('a body moved while time stands still is drawn where it was put', (): void => {
  const sample = strideSample();
  for (let frame: number = 0; frame <= 10; frame += 1) sample(pose(SPEED * DT * frame), DT, true, true);
  assert.equal(sample(pose(2), 0, true, true).pos.x, 2);
});
