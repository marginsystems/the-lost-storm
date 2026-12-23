import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FIRES, zoneFires } from './parse-weather.ts';
import { ContentError } from './read.ts';

void test('fires burn as their props say unless an area makes them stronger and lets them reach further', (): void => {
  assert.deepEqual(zoneFires(undefined, 'zone.fires'), DEFAULT_FIRES);
  assert.deepEqual(DEFAULT_FIRES, { gain: 1, reach: 1 });
  assert.deepEqual(zoneFires({ gain: 2.4, reach: 1.5 }, 'zone.fires'), { gain: 2.4, reach: 1.5 });
});

void test('a fire strength of nothing or with a part missing is refused', (): void => {
  assert.throws((): unknown => zoneFires({ gain: 0, reach: 1 }, 'zone.fires'), ContentError);
  assert.throws((): unknown => zoneFires({ gain: 2 }, 'zone.fires'), ContentError);
});
