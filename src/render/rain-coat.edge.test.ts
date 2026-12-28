import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { patchRainShader } from './rain-coat.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

void test('puddles keep reflecting through the screen edge while distortion eases out', (): void => {
  for (const kind of ['tile', 'layers', 'lake', 'film'] as const) {
    const shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
    patchRainShader(shader, kind, 0.8, GLOW_CLOCK);
    const source: string = shader.fragmentShader;
    assert.match(source, /rainBent = rainAt \+ rainBend \* rainFade \* rainCover/);
    assert.match(source, /rainTapBorder = min\( rainTap, 1\.0 - rainTap \)/);
    assert.match(source, /textureLod\( uRainMirror, clamp\( rainTap, 0\.0, 1\.0 \), 0\.0 \)/);
    assert.match(source, /rainValid = smoothstep\( -[\d.]+, 0\.0, min\( rainTapBorder\.x, rainTapBorder\.y \)/);
    assert.match(source, /rainShare = rainFresnel \* rainCover \* rainValid;/);
  }
});
