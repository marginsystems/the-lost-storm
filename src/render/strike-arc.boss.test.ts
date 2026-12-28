import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coilBias, easeInOut, impactScale } from './motion-blend.ts';
import { enemyTiming, type StrikeTiming } from './strike-arc.ts';

const BASE: StrikeTiming = { fade: 0.05, follow: 1.4 };

void test('a heavy blade has time to fall and still arrives on the authored contact', (): void => {
  for (const [clip, windup] of [['Sword_Slam_Charged', 1.87], ['Sword_Sweep', 1.2]] as const) {
    const timing: StrikeTiming = enemyTiming(BASE, clip, windup, true);
    assert.equal(timing.follow, BASE.follow);
    for (const hz of [30, 60, 120]) {
      let left: number = windup;
      let phase: number = 0;
      while (left > 0) {
        const step: number = Math.min(left, 1 / hz);
        const rate: number = impactScale(left, windup, step, timing.bias);
        assert.ok(rate > 0 && rate < 1.7);
        phase += rate * step / windup;
        left -= step;
      }
      assert.ok(Math.abs(phase - 1) < 1e-6);
    }
  }
});

void test('a boss eases the sword into a casting guard before the first quarter of the tell ends', (): void => {
  const timing: StrikeTiming = enemyTiming(BASE, 'Spell_Simple_Shoot', 0.75, true);
  assert.equal(timing.bias, coilBias(0.75));
  assert.equal(timing.follow, BASE.follow);
  assert.ok(timing.fade <= 0.75 / 4);
  const step: number = 1 / (60 * timing.fade);
  for (let t: number = 0; t < 1; t += step) assert.ok(easeInOut(t + step) - easeInOut(t) < 0.15);
});

void test('regular enemies and quick boss blows keep the ordinary windup and transfer', (): void => {
  for (const [windup, boss] of [[1.87, false], [0.3, true]] as const) {
    assert.deepEqual(enemyTiming(BASE, 'Sword_Slam_Charged', windup, boss), { ...BASE, bias: coilBias(windup) });
  }
});
