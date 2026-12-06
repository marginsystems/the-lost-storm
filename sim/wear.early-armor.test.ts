import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import { heroBase, lookOf, wornBasesOf } from './wear.ts';

const CONTENT: Content = loadContent();

void test('the early chest and boot pairings select their own artwork and still fit charms over the coat', (): void => {
  const charm: string = must(CONTENT.wearables.get('gale_charm')?.fits['coat'], 'gale charm coat fit');
  for (const rig of ['hero_man', 'hero_woman']) {
    const base: readonly string[] = heroBase(CONTENT, rig);
    const squall: readonly string[] = lookOf(CONTENT, rig, base, wornBasesOf({ chest: 'squall_plate', feet: 'strider_boots', charm: 'gale_charm' })).wearables;
    const warden: readonly string[] = lookOf(CONTENT, rig, base, wornBasesOf({ chest: 'stormwarden_plate', feet: 'warden_boots', charm: 'gale_charm' })).wearables;
    assert.ok(squall.includes('squall_hauberk') && squall.includes('strider_boots') && squall.includes(charm), rig);
    assert.ok(warden.includes('stormwarden_plate') && warden.includes('warden_field_boots') && warden.includes(charm), rig);
  }
});

void test('later equipment sharing the original armor retains its visual definitions', (): void => {
  assert.deepEqual(CONTENT.itemBases.get('cairnheart_plate')?.wear, ['stormwarden_hauberk']);
  assert.deepEqual(CONTENT.itemBases.get('stormrunner_boots')?.wear, ['leather_boots']);
  assert.deepEqual(CONTENT.itemBases.get('millrun_boots')?.wear, ['warden_boots']);
});
