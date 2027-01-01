import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHORE_GROUND_LOOK, shoreGroundParts } from './shore-ground-shader.ts';

type Film = Readonly<Record<'film' | 'filmFull' | 'level' | 'soft', number>>;
type Pool = Readonly<Record<'glossFrom' | 'grain', number>>;

void test('standing water reflects the sky as level water, whatever stone lies under it and whatever rain falls on it', (): void => {
  const { glow } = shoreGroundParts();
  assert.match(glow, /vec3 shoreLevel = normalize\( normalMatrix \* vShoreUp \);/);
  assert.match(glow, /reflect\( - shoreEye, normalize\( mix\( normal, shoreLevel, shoreFilm \* 0\.93 \) \) \)/);
  const { film, filmFull, level, soft }: Film = SHORE_GROUND_LOOK.still;
  assert.ok(level > 0.9 && level < 1);
  assert.ok(soft >= 1);
  const { glossFrom, grain }: Pool = SHORE_GROUND_LOOK.pool;
  assert.ok(film > 0 && filmFull > film && filmFull < glossFrom);
  assert.ok(grain > 1);
});

void test('the edge of a pool is never thinner than the grain it crosses', (): void => {
  assert.match(shoreGroundParts().surface, /float poolSoft = max\( 0\.1, fwidth\( level \) \* 3\.5 \);[\s\S]*\n  pool = smoothstep\( 0\.0, poolSoft, level \);/);
});
