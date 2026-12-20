import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forgeCues, forgeMotion } from './lava-forge.ts';

void test('the drive raises the rack by ten tooth pitches before the bare sector releases it', () => {
  for (let i = 0; i <= 180; i++) {
    const pose = forgeMotion(i / 100);
    assert.ok(Math.abs(2 * pose.drive + pose.pin - Math.PI / 20) < 1e-10);
    assert.ok(Math.abs(pose.height - pose.drive * 1.2) < 1e-10);
  }
  assert.ok(Math.abs(forgeMotion(1.8).height - 10 * Math.PI * 0.06) < 1e-10);
  assert.ok(forgeMotion(2.2).height > 0);
  assert.equal(forgeMotion(2.21).height, 0);
  assert.ok(forgeMotion(2.27).height > 0);
  assert.equal(forgeMotion(2.6).height, 0);
});

void test('each strike starts exactly one impact sound and spark burst across frame rates', () => {
  for (const fps of [15,24,60,144]) {
    const impacts = [];
    for (let frame = 1; frame <= 15 * fps; frame++) {
      const now = frame / fps;
      const cues = forgeCues((frame-1)/fps,now,{ x: 0, z: 0 });
      for (const cue of cues) {
        if (cue.type !== 'forge_hit') continue;
        const pose = forgeMotion(now);
        assert.ok(pose.age >= -1e-10 && pose.age <= 1/fps + 1e-10);
        impacts.push(pose.stroke);
      }
    }
    assert.deepEqual(impacts, [0,1,2,3]);
  }
});
