import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { generateItem } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { must } from '../../test/support.ts';
import { founder } from './search-build.ts';
import { fight } from './search-fight.ts';

void test('a sustained main spin can stay on target past the short hold and the short tactic is still available', (): void => {
  const content = loadContent();
  const rng = createRng(31415);
  const candidate = founder(content, rng, 20, 'warden_broadsword');
  const weapon = must(generateItem(content, rng, 1000, 20, 'the_millwheel', null), 'Millwheel');
  const spinner = { ...candidate, gear: { ...candidate.gear, weapon } };
  const short = fight(content, 20, spinner, 31416, false, 'primary');
  const long = fight(content, 20, spinner, 31416, false, 'sustain');
  assert.equal(long.seconds, short.seconds);
  assert.deepEqual(long.casts, ['Millwheel']);
  assert.ok(short.casts.length > long.casts.length);
  assert.ok(long.damage > 0 && long.mana >= 0);
});

void test('sustained steering leaves discrete primary attacks alone', (): void => {
  const content = loadContent();
  const hero = founder(content, createRng(17), 50, 'warden_arbalest');
  const normal = fight(content, 50, hero, 12, true, 'primary');
  assert.deepEqual(fight(content, 50, hero, 12, true, 'sustain'), { ...normal, policy: 'sustain' });
});
