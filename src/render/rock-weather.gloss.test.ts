import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROCK_WEATHER } from './rock-weather.ts';
import { shoreGroundParts } from './shore-ground-shader.ts';

const BRIGHTEST: number = 25;

void test('wet rock shines without burning to white', (): void => {
  const { rough }: Readonly<Record<'rough', number>> = ROCK_WEATHER.rain;
  const peak: number = 1 / rough ** 4;
  assert.ok(peak < BRIGHTEST, `${peak}`);
  assert.ok(rough < 0.6);
});

void test('the rim of a pool lies flat before it turns to mirror, so no slope of it glares', (): void => {
  const { surface } = shoreGroundParts();
  assert.match(surface, /, smoothstep\( ([\d.]+), 1\.0, pool \) \);\s+lean = mix\( lean, vec2\( 0\.0 \), smoothstep\( 0\.0, \1, pool \)/);
});
