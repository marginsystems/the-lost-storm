import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHORE_GROUND_LOOK, shoreGroundParts } from './shore-ground-shader.ts';

type Film = Readonly<Record<'film' | 'filmFull', number>>;
type Pool = Readonly<Record<'glossFrom' | 'grain', number>>;

void test('thin water reflects as flat water, whatever stone lies under it', (): void => {
  const { glow } = shoreGroundParts();
  assert.match(glow, /vec3 shoreLevel = normalize\( mix\( normal, normalize\( normalMatrix \* vShoreUp \), shoreFilm \) \);/);
  assert.match(glow, /reflect\( - shoreEye, shoreLevel \)/);
  assert.match(glow, /dot\( shoreLevel, shoreEye \)/);
  const { film, filmFull }: Film = SHORE_GROUND_LOOK.still;
  const { glossFrom, grain }: Pool = SHORE_GROUND_LOOK.pool;
  assert.ok(film > 0 && filmFull > film && filmFull < glossFrom);
  assert.ok(grain > 1);
});

void test('the edge of a pool is never thinner than the grain it crosses', (): void => {
  assert.match(shoreGroundParts().surface, /float pool = smoothstep\( 0\.0, max\( 0\.1, fwidth\( level \) \* 3\.5 \), level \);/);
});
