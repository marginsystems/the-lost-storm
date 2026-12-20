import assert from 'node:assert/strict';
import { test } from 'node:test';
import { windPose } from './wind-bell.ts';

void test('gusts keep the 36:24 gear train engaged and release the hammer once per cam revolution', () => {
  let last = windPose(0);
  let impacts = 0;
  for (let i = 1; i <= 3600; i++) {
    const pose = windPose(i / 60);
    assert.ok(pose.turns > last.turns);
    assert.ok(Math.abs(pose.turns * 2 * Math.PI + pose.wheel * 1.5) < 1e-10);
    assert.ok(pose.hammer >= -0.31 && pose.hammer <= 0);
    if (last.hammer < 0 && pose.hammer === 0) impacts++;
    last = pose;
  }
  assert.equal(impacts, 9);
});
