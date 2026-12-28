import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { patchRainShader } from './rain-coat.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

void test('wet receivers skip only fully faded wakes and drips with zero weight', (): void => {
  for (const kind of ['tile', 'layers', 'lake', 'film'] as const) {
    const shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
    patchRainShader(shader, kind, 0.8, GLOW_CLOCK);
    const source: string = shader.fragmentShader;
    const wake: string = source.slice(source.indexOf('vec2 rainWakes('), source.indexOf('void main()'));
    assert.match(wake, /float resolved = 1\.0 - smoothstep\([^;]+;\s*if \( resolved <= 0\.0 \) return vec2\( 0\.0 \);/);
    assert.ok(wake.indexOf('return vec2( 0.0 )') < wake.indexOf('for ( int i'));
    assert.match(wake, /return slope \* [\d.]+ \* resolved;/);
    if (kind === 'film') assert.doesNotMatch(source, /rainSlope \+= .*rain(?:Drips|Wind)/);
    else assert.match(source, /if \( rainFine > 0\.0 && uRainFall > 0\.0 \) rainSlope \+= \( rainDrips\( rainPoint\.xz \) \+ rainWind\( rainPoint\.xz, uRainTime \) \) \* rainFine \* min\( 1\.0, uRainFall/);
  }
});
