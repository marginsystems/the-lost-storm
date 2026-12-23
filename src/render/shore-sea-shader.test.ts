import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShoreSeaParts } from './shore-sea-shader.ts';
import { SHORE_SEA_LOOK, shoreSeaParts } from './shore-sea-shader.ts';
import { VOID_VIEW } from './void-view.ts';

function rising(...steps: readonly number[]): boolean {
  return steps.every((step: number, index: number): boolean => index === 0 || step > (steps[index - 1] ?? Infinity));
}

void test('every number of the surf reaches its shader', (): void => {
  const parts: ShoreSeaParts = shoreSeaParts();
  for (const part of [parts.head, parts.surface]) assert.doesNotMatch(part, /\$|undefined|NaN/);
});

void test('a wave runs up the sand past the waterline and falls back behind it', (): void => {
  const { swash } = SHORE_SEA_LOOK;
  assert.ok(rising(swash.low, 0, swash.high));
  assert.ok(rising(0, swash.upTo, swash.downFrom, 1));
});

void test('the sand a wave leaves behind turns dark as well as glossy, and the water over it is not darkened twice', (): void => {
  const { surface } = shoreSeaParts();
  const { dark, damp } = SHORE_SEA_LOOK.swash;
  const darkened: number = surface.indexOf(`ground *= mix( 1.0, ${dark}, seaWet * ${damp} * ( 1.0 - damp ) * ( 1.0 - sea ) );`);
  assert.ok(darkened > surface.indexOf('float seaWet =') && darkened < surface.indexOf('vec3 seaBody ='));
});

void test('the mist stands behind the water: it clears before the waves and closes where the sea fades out', (): void => {
  const { land, bank } = VOID_VIEW;
  const { mist, line, swash } = SHORE_SEA_LOOK;
  assert.ok(rising(-land.bank, land.from, land.to), 'the mist edges are in order');
  assert.ok(rising(land.to, line.at - line.sway / 2 + swash.low), 'the waves break in clear air');
  assert.ok(rising(-land.bank - 1, mist.from, land.from) && rising(-bank.back, land.from), 'the sea ends inside the mist');
});
