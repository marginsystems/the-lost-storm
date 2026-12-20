import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { feedMomentum } from './momentum.ts';
import { payCost } from './skills.ts';

for (const id of ['cleave_millwheel', 'cleave_firewheel']) {
  void test(`${id} charges per turn and never multiplies mana returns by pack size`, (): void => {
    const world = shapeArena([]);
    const hero = world.player;
    const skill = must(world.content.skills.get(id), id);
    const momentum = must(skill.momentum, id);
    for (const hits of [0, 1, 12]) {
      hero.mana = skill.manaCost;
      hero.momentum.value = 0;
      assert.ok(payCost(hero, skill));
      feedMomentum(world, hero, skill, hits);
      assert.equal(hero.mana, hits === 0 ? 0 : momentum.manaPerHit);
      assert.equal(hero.momentum.value, Math.min(momentum.cap, hits * momentum.perHit));
      assert.equal(payCost(hero, skill), false);
    }
  });
}

void test('Millwheel rewards a killing turn once without funding the next spin', (): void => {
  const world = shapeArena([]);
  const hero = world.player;
  const skill = must(world.content.skills.get('cleave_millwheel'), 'wheel');
  assert.equal(skill.manaCost, 6);
  for (const hits of [1, 12]) {
    hero.mana = skill.manaCost;
    assert.ok(payCost(hero, skill));
    feedMomentum(world, hero, skill, hits, true);
    assert.equal(hero.mana, 2.6);
    assert.equal(payCost(hero, skill), false);
  }
});
