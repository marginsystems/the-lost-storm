import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { World } from '../../sim/world/types.ts';
import { vowLine, vowsWaiting, vowTiers } from './run-vows-model.ts';
import type { VowChoice, VowTierView } from './run-vows-model.ts';

const content: Content = loadContent();

function best(depth: number, vows: readonly string[]): World {
  const world: World = worldIn(content, content.world.town, 4);
  world.run.bestDepth = depth;
  world.run.vows = vows;
  return world;
}

void test('a tier that is not open yet names its depth and still shows what it holds', (): void => {
  const tiers: VowTierView[] = vowTiers(best(12, []));
  assert.deepEqual(tiers.map((tier: VowTierView): string => tier.heading), ['Clear Depth 60 to swear one of these', 'Clear Depth 70 to swear one of these', 'Clear Depth 80 to swear one of these']);
  assert.ok(tiers.every((tier: VowTierView): boolean => !tier.open && tier.choices.length === 3 && tier.choices.every((choice: VowChoice): boolean => choice.text !== '' && !choice.sworn)));
});

void test('an open tier asks for a choice, then names the vow that was sworn', (): void => {
  const world: World = best(70, ['vow_cup']);
  const tiers: VowTierView[] = vowTiers(world);
  assert.equal(tiers[0]?.heading, 'Depth 60 · Vow of the Cup');
  assert.equal(tiers[1]?.heading, 'Depth 70 · Choose a vow');
  assert.deepEqual(tiers[0].choices.filter((choice: VowChoice): boolean => choice.sworn).map((choice: VowChoice): string => choice.id), ['vow_cup']);
  assert.equal(vowsWaiting(world), 1);
});

void test('the start pane says which depth opens the next vows and stops when all are open', (): void => {
  assert.equal(vowLine(best(58, []), 58), 'Clear Depth 60 to open the next choice of vows.');
  assert.equal(vowLine(best(58, []), 61), 'Clear this Depth to open a new choice of vows.');
  assert.equal(vowLine(best(80, []), 81), '');
});
