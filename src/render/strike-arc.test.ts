import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip } from 'three';
import { impactScale } from './motion-blend.ts';
import { strikeTiming, type StrikeTiming } from './strike-arc.ts';

const CLEAVE = [
  ['Sword_Combo_A', 1.4, 0.18, 0.366, 0.14, 0.2],
  ['Sword_Combo_B', 1.567, 0.16, 0.328, 0.14, 0.2],
  ['Sword_Combo_C', 2, 0.345, 0.69, 0.24, 0.3],
] as const;

void test('a hasted chain reaches its contact and hands the blade over before the clip unwinds', (): void => {
  for (const [name, length, hit, ready, windup, recovery] of CLEAVE) {
    const clip = new AnimationClip(name, length, []);
    const impactTime: number = hit * length;
    for (const speed of [1, 1.4]) {
      const duration: number = windup / speed;
      const rest: number = recovery / speed;
      const arc: StrikeTiming = strikeTiming({ clip, impactTime }, duration, rest, 0.04, 0.1);
      assert.ok(arc.fade < duration);
      let left: number = duration;
      let time: number = 0;
      for (const part of [0.2, 0.17, 0.24, 0.39]) {
        const step: number = part * duration;
        time += step * impactTime / duration * impactScale(left, duration, step, arc.bias);
        left -= step;
      }
      assert.ok(Math.abs(time - impactTime) < 1e-6);
      assert.ok(Math.abs((time + arc.follow * rest) / length - ready) < 1e-6);
    }
  }
});

void test('only the Warrior reverse uses the full blend to transfer from the opening stroke', (): void => {
  const clip = new AnimationClip('Sword_Combo_B', 1.567, []);
  const entry = { clip, impactTime: clip.duration * 0.16 };
  const fallback = strikeTiming(entry, 0.1, 0.16, 0.04, 0.1);
  const arc = strikeTiming(entry, 0.1, 0.16, 0.04, 0.1, 'attack_b');
  assert.equal(arc.fade, 0.1);
  assert.ok(arc.fade > fallback.fade);
  assert.equal(arc.follow, fallback.follow);
  assert.deepEqual(strikeTiming(entry, 0.1, 0.16, 0.04, 0.1, 'attack'), fallback);
  clip.name = 'Sword_Combo_A';
  assert.deepEqual(strikeTiming(entry, 0.1, 0.16, 0.04, 0.1, 'attack_b'), strikeTiming(entry, 0.1, 0.16, 0.04, 0.1));
  for (const hz of [30, 60, 120]) {
    let elapsed: number = 0;
    for (let i: number = 0; i < hz / 10; ++i) {
      const left: number = 0.1 - i / hz;
      const rate: number = impactScale(left, 0.1, 1 / hz, arc.bias);
      if (i === 0) assert.ok(rate > impactScale(left, 0.1, 1 / hz, fallback.bias));
      assert.ok(rate > 0);
      elapsed += rate / hz;
    }
    assert.ok(Math.abs(elapsed - 0.1) < 1e-6);
  }
});

void test('Millrace distributes the falling sword across the last part of its windup without moving contact', (): void => {
  const clip = new AnimationClip('Sword_Slam', 7 / 3, []);
  const entry = { clip, impactTime: 0.274 * clip.duration };
  const arc = strikeTiming(entry, 0.2, 0.3, 0.04, 0.1, 'slam_millrace');
  assert.ok(arc.heaveLead !== undefined && arc.heaveLead > 0);
  for (const hz of [30, 60, 120]) {
    let time: number = 0;
    let falling: number = 0;
    for (let i: number = 0; i < hz / 5; ++i) {
      const rate: number = impactScale(0.2 - i / hz, 0.2, 1 / hz, arc.bias, arc.heaveLead);
      assert.ok(rate > 0);
      time += entry.impactTime * rate / (hz * 0.2);
      if (time >= 0.56) falling++;
    }
    assert.ok(falling >= hz / 20);
    assert.ok(Math.abs(time - entry.impactTime) < 1e-6);
  }
  assert.equal(strikeTiming(entry, 0.2, 0.3, 0.04, 0.1).bias, undefined);
  assert.equal(strikeTiming(entry, 0.2, 0.3, 0.04, 0.1, 'slam').heaveLead, undefined);
});

void test('an unrelated clip or a later contact keeps its full release', (): void => {
  for (const name of ['Sword_Sweep', 'Sword_Combo_B', 'bow']) {
    const clip = new AnimationClip(name, 1.2, []);
    const arc: StrikeTiming = strikeTiming({ clip, impactTime: 0.8 }, 1, 0.3, 0.1, 0.05);
    assert.equal(arc.bias, undefined);
    assert.equal(arc.fade, 0.05);
    assert.ok(Math.abs(arc.follow - 1) < 1e-6);
  }
});
