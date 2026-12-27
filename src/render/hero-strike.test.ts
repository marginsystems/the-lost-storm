import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { heroStrike, strikeBias, strikeTurn, type Strike } from './hero-strike.ts';
import { impactScale } from './motion-blend.ts';

const ACTIONS = ['attack', 'attack_b', 'attack_c', 'slam_charged', 'cast', 'cast_projectile', 'shoot'] as const;

void test('a strike takes its time gathering and accelerates into the authored marker without overspeeding', (): void => {
  for (const animation of ACTIONS) {
    const strike: Strike | null = heroStrike(animation);
    for (const rate of [0.8, 2.7, 5]) {
      const bias: number | undefined = strikeBias(strike, rate, 5);
      assert.ok(bias !== undefined);
      if (rate < 1) assert.ok(bias > 0.5);
      const windup: number = 0.25;
      let left: number = windup;
      let position: number = 0;
      for (const seconds of [0.012, 0.058, 0.055, 0.11, 0.015]) {
        const speed: number = rate * impactScale(left, windup, seconds, bias);
        assert.ok(speed > 0 && speed <= 5);
        left -= seconds;
        position += speed * seconds;
        if (Math.abs(left - windup / 2) < 1e-6 && rate < 1) assert.ok(position < rate * windup * 0.44);
      }
      assert.ok(Math.abs(position - rate * windup) < 1e-6);
    }
  }
});

void test('attacks, spell thrusts and crossbow recoil share the authored contact and finish without residual rotation', (): void => {
  const pose: Vector3 = new Vector3();
  for (const animation of ACTIONS) {
    const strike: Strike | null = heroStrike(animation);
    assert.ok(strike !== null);
    strikeTurn(pose, strike, 0.12, 0.2, 0.3);
    const loaded: Vector3 = pose.clone();
    assert.ok(loaded.length() > 0.07);
    strikeTurn(pose, strike, 0.2, 0.2, 0.3);
    assert.equal(pose.length(), 0);
    strikeTurn(pose, strike, 0.27, 0.2, 0.3);
    assert.ok(loaded.dot(pose) < 0);
    assert.equal(pose.x < 0, animation === 'shoot');
    strikeTurn(pose, strike, 0.5, 0.2, 0.3);
    assert.equal(pose.length(), 0);
    strikeTurn(pose, strike, 0.2, 0.2, 0);
    assert.equal(pose.length(), 0);
  }
});

void test('evasive, spinning and reaction clips keep their existing curves', (): void => {
  for (const animation of ['roll', 'cast_dodge_roll_slip', 'spin_upright', 'hit_reel']) {
    assert.equal(heroStrike(animation), null);
    assert.equal(strikeBias(heroStrike(animation), 1, 5), undefined);
  }
});
