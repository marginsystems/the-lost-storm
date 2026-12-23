import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WAKE_GROUND_HEAD, WAKE_GROUND_LOOK } from './wake-ground-shader.ts';

type Pool = Readonly<Record<'edge' | 'silt' | 'stand', number>>;

void test('the water where a new player wakes lies over the grain of the stone, so its edge never breaks into single dots', (): void => {
  const from: number = WAKE_GROUND_HEAD.indexOf('float calmHigh');
  const level: string = WAKE_GROUND_HEAD.slice(from, WAKE_GROUND_HEAD.indexOf('float pool ='));
  assert.ok(from > 0);
  assert.match(level, /texture2D\( uWakeStoneBump, slabUv, 3\.0 \)/);
  assert.match(level, /float stands = calmPaved \* calmHigh/);
  assert.doesNotMatch(level, /slabHigh|earth\.g/);
});

void test('whole stones still stand dry in the water', (): void => {
  const { edge, silt, stand }: Pool = WAKE_GROUND_LOOK.pool;
  assert.ok(stand - silt > edge * 2);
});
