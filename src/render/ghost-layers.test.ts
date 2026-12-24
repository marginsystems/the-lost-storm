import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WEAR_REGIONS } from '../../sim/content/wear-types.ts';
import { bodyLayer, GHOST_LAYERS, wornLayer } from './ghost-layers.ts';
import { GROUND_FILM } from './ground-film.ts';

void test('clothes are painted before the skin under them, and hair last', (): void => {
  assert.ok(wornLayer('chest') < bodyLayer('body') && bodyLayer('body') < bodyLayer('hair'));
  for (const region of WEAR_REGIONS) assert.equal(wornLayer(region) < bodyLayer('body'), region !== 'hair' && region !== 'beard', region);
  for (const hair of ['hair', 'hair_crown', 'hair_hood']) assert.equal(bodyLayer(hair), GHOST_LAYERS.hair, hair);
});

void test('a see-through figure stays above the films on the ground and below every effect', (): void => {
  for (const layer of Object.values(GHOST_LAYERS)) assert.ok(layer > GROUND_FILM.order && layer <= 0);
});
