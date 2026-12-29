import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform, Vector4 } from 'three';
import { ShaderLib } from 'three';
import { patchRainShader } from './rain-coat.ts';
import { clearRainSteps, pressRain, RAIN_STEPS, WAKE } from './rain-steps.ts';

void test('wet receivers stop reading expired steps without losing a delayed wave or a wrapped pair', (): void => {
  const uniforms: Record<string, IUniform> = {};
  const clock: IUniform<number> = { value: 10 };
  const shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms };
  patchRainShader(shader, 'layers', 0.7, clock);
  const count = (): unknown => uniforms['uRainStepCount']?.value;
  assert.match(shader.fragmentShader, /for \( int i = 0; i < uRainStepCount; i\+\+ \)/);
  clearRainSteps();
  try {
    assert.equal(count(), 0);
    for (let i: number = 0; i < WAKE.pairs; i += 1) pressRain(i, 0, 1, 0, clock.value, 1);
    clock.value += WAKE.life + WAKE.delay / 2;
    assert.equal(count(), RAIN_STEPS.length);
    pressRain(3, 5, 0, 1, clock.value, 1);
    clock.value += WAKE.delay;
    assert.equal(count(), 2);
    clock.value += WAKE.life + WAKE.delay;
    assert.equal(count(), 0);
    clock.value = 10;
    assert.equal(count(), RAIN_STEPS.length);
    clearRainSteps();
    clock.value = 100000;
    pressRain(0, 0, 1, 0, clock.value, 1);
    clock.value += WAKE.life + WAKE.delay;
    const heel: Vector4 | undefined = RAIN_STEPS[1];
    assert.ok(heel);
    const age: number = Math.fround(Math.fround(clock.value) - Math.fround(heel.z));
    assert.equal(count(), age < Math.fround(WAKE.life) ? 2 : 0);
  } finally {
    clearRainSteps();
  }
});
