import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { wearLayers } from '../wear.ts';
import { loadContent } from './content.ts';

void test('the male Traveller selects only the fitted boot in the shared outfit', (): void => {
  const outfits = loadContent().wearables;
  const boots = must(outfits.get('traveller_boots'), 'starter boots');
  assert.deepEqual(wearLayers(boots, 'man'), [{ model: 'models/wear/man/ranger.glb', pieces: ['Traveller_Feet'] }]);
  assert.deepEqual(wearLayers(boots, 'woman'), [{ model: 'models/wear/woman/ranger.glb', pieces: ['Ranger_Feet'] }]);
  const plate = must(outfits.get('iron_sabatons'), 'sabatons');
  assert.deepEqual(wearLayers(plate, 'man'), [
    { model: 'models/wear/man/ranger.glb', pieces: ['Ranger_Feet'] },
    { model: 'models/wear/man/armour.glb', pieces: ['Plate_Boots'] },
  ]);
});
