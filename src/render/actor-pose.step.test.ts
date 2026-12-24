import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodyStep } from './actor-pose.ts';

const DT: number = 0.02;

void test('a drawn body moves at the pace of its actor, and not at all while it is held still in time', (): void => {
  assert.equal(bodyStep(DT, { deadTime: 0, held: false }), DT);
  assert.equal(bodyStep(DT, { deadTime: 0, held: false, tempo: 0.5 }), DT / 2);
  assert.equal(bodyStep(DT, { deadTime: 0, held: false, tempo: 3 }), DT);
  assert.equal(bodyStep(DT, { deadTime: 0, held: false, tempo: 0 }), 0);
  assert.equal(bodyStep(DT, { deadTime: 0, held: true, tempo: 0 }), 0);
});

void test('a dead body falls at full pace, even one killed while it was held', (): void => {
  assert.equal(bodyStep(DT, { deadTime: 0.1, held: true, tempo: 0 }), DT);
  assert.equal(bodyStep(DT, { deadTime: 0.1, held: false, tempo: 0.3 }), DT);
});
