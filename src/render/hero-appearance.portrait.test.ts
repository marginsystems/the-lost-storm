import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { createAppearanceMaterials, type AppearanceShader } from './hero-appearance.ts';

void test('portrait eye detail stays independent of the chosen iris dye', (): void => {
  for (const enabled of [false, true]) {
    const shader: AppearanceShader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader };
    const actor = createAppearanceMaterials(DEFAULT_APPEARANCE, enabled);
    actor.bindEyes(shader);
    actor.set({ ...DEFAULT_APPEARANCE, eyeColor: 2 });
    assert.equal(shader.uniforms['uPortraitEyes']?.value, enabled);
    assert.match(shader.fragmentShader, /if \( uPortraitEyes \)/);
  }
});
