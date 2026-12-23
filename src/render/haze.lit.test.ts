import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';
import type { ZoneHaze } from '../../sim/content/ambience-types.ts';
import { DEFAULT_HAZE, zoneHaze } from '../../sim/content/parse-look.ts';
import { createHaze, hazeFragment } from './haze.ts';
import type { Haze } from './haze.ts';
import { blendHaze } from './shore-look.ts';

const LIT = 0.05;

void test('mist lies everywhere unless a zone asks for it only where light falls', (): void => {
  assert.equal(DEFAULT_HAZE.lit, 0);
  const haze: Haze = createHaze();
  haze.setZone({ ...DEFAULT_HAZE, color: '#203040' });
  assert.equal(haze.uniforms.hazeDrift.value.w, 0);
  haze.setZone({ ...DEFAULT_HAZE, color: '#203040', lit: LIT });
  assert.equal(haze.uniforms.hazeDrift.value.w, LIT);
});

void test('the shader thins the mist by the light under it and leaves it whole when the zone does not ask', (): void => {
  const fragment: string = hazeFragment(OutputShader.fragmentShader);
  assert.match(fragment, /float shown = hazeDrift\.w > 0\.0 \? clamp\( peak \/ max\( hazeDrift\.w, .+ \), 0\.0, 1\.0 \) : 1\.0;/);
  assert.match(fragment, /\* clear \* shown;/);
});

void test('the light the mist needs is read from the zone, refused below zero and carried through a change of mist', (): void => {
  const thin: ZoneHaze = zoneHaze({ lit: LIT }, '#000000', 'zone');
  assert.equal(thin.lit, LIT);
  assert.throws((): unknown => zoneHaze({ lit: -1 }, '#000000', 'zone.haze'), /zone\.haze\.lit/);
  assert.equal(blendHaze({ ...thin, lit: 0 }, thin, 0.5).lit, LIT / 2);
});
