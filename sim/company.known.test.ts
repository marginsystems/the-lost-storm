import assert from 'node:assert/strict';
import { test } from 'node:test';
import { played } from '../test/save-support.ts';
import { must } from '../test/support.ts';
import { companyKnown } from './company.ts';
import type { World } from './world/types.ts';

void test('a hero knows the Echoes once they learned the call, or once an Echo carries something', (): void => {
  const world: World = played();
  const hero = world.player;
  hero.learned = hero.learned.filter((id: string): boolean => id !== 'echo_company');
  assert.equal(companyKnown(world.content, hero), false);
  hero.learned.push('echo_company');
  assert.equal(companyKnown(world.content, hero), true);
  hero.learned.pop();
  const first = must(hero.company[0], 'an Echo');
  first.gear.chest = must(hero.inventory[0], 'an item');
  assert.equal(companyKnown(world.content, hero), true);
  first.gear.chest = null;
  first.xp = 1;
  assert.equal(companyKnown(world.content, hero), true);
});
