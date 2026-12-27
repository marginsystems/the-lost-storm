import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import { lookOf, wornBasesOf, wornWearables } from './wear.ts';

const content = loadContent();

void test('only matching male starter gear switches to full trousers and boot-only feet', (): void => {
  const pair = { legs: 'traveller_trousers', feet: 'traveller_boots' };
  const clothes = (rig: string, gear: Readonly<Record<string, string>>): readonly string[] =>
    lookOf(content, rig, [], wornBasesOf(gear)).wearables;
  const set = clothes('hero_man', pair);
  assert.ok(set.includes('traveller_fitted_trousers') && set.includes('traveller_ankle_boots'));
  assert.ok(!set.includes(pair.legs) && !set.includes('traveller_field_boots'));
  assert.ok(clothes('hero_man', { ...pair, feet: 'iron_sabatons' }).includes(pair.legs));
  assert.ok(clothes('hero_man', { ...pair, legs: 'iron_greaves' }).includes('traveller_field_boots'));
  assert.ok(clothes('hero_wight_woman', pair).includes(pair.feet));
  assert.ok(wornWearables(content, 'human_man', Object.values(pair), null).includes(pair.legs));
});
