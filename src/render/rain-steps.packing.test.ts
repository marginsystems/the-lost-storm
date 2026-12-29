import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector4 } from 'three';
import { ShaderLib } from 'three';
import { must } from '../../test/support.ts';
import { patchRainShader } from './rain-coat.ts';
import { clearRainSteps, pressRain, RAIN_STEPS, rainWaves, WAKE } from './rain-steps.ts';

function active(time: number): readonly Vector4[] {
  const waves: readonly Vector4[] = rainWaves(time);
  const end: number = waves.findIndex((wave: Vector4): boolean => wave.w === 0);
  return end < 0 ? waves : waves.slice(0, end);
}

void test('the wet shader stops at the first empty slot and sees new impacts even at a fixed clock', (): void => {
  clearRainSteps();
  const clock = { value: 4 };
  const shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  patchRainShader(shader, 'tile', 0.55, clock);
  assert.match(shader.fragmentShader, /if \( wake\.w <= 0\.0 \) break;/);
  assert.deepEqual(active(clock.value), []);
  pressRain(3, 5, 1, 0, 3, WAKE.heavy);
  assert.equal(active(clock.value).length, 2);
  pressRain(3, 5, 1, 0, 3.99, WAKE.step);
  assert.equal(active(clock.value).length, 3);
  clearRainSteps();
  assert.deepEqual(active(clock.value), []);
});

void test('packed waves preserve the original heel and toe equations across wrap, delay, fade and rewind', (): void => {
  clearRainSteps();
  for (let i: number = 0; i <= WAKE.pairs; i += 1) pressRain(i, i + 1, 3, 4, i / 10, WAKE.impact);
  for (const time of [0.1, 0.12, 0.15, 1, 1.54, 1.6, 3, 1]) {
    const waves: readonly Vector4[] = active(time);
    let count: number = 0;
    for (const [i, foot] of RAIN_STEPS.entries()) {
      const age: number = Math.fround(Math.fround(time) - Math.fround(foot.z));
      if (age <= 0 || age >= Math.fround(WAKE.life)) continue;
      const heel: Vector4 = must(RAIN_STEPS[i - i % 2], 'heel');
      const wave: Vector4 = must(waves[count], 'active wave');
      const carried: number = age * WAKE.carry;
      const t: number = Math.min(1, age / WAKE.ease);
      assert.equal(wave.x, foot.x + (foot.x - heel.x) * carried);
      assert.equal(wave.y, foot.y + (foot.y - heel.y) * carried);
      assert.equal(wave.z, age * (WAKE.speed + WAKE.shift * (foot.w - i % 2)));
      assert.ok(Math.abs(wave.w - foot.w * t ** 2 * (3 - 2 * t) * (1 - age / WAKE.life) ** 2) < 1e-12);
      count += 1;
    }
    assert.equal(waves.length, count);
  }
  clearRainSteps();
});
