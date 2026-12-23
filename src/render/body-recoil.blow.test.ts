import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SkillDef } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { dummy, offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import type { Blow, DamageEvent } from './body-recoil.ts';
import { blowOn } from './body-recoil.ts';

function struck(world: World, monster: MonsterState, knockback: number): Blow {
  const skill: SkillDef = { ...shapeSkill('test_heave'), knockback };
  const event: Pick<DamageEvent, 'amount' | 'dealt' | 'crit' | 'direction' | 'skill'> = { amount: 5, dealt: 5, crit: false, direction: { x: 2, z: 0 }, skill };
  return must(blowOn(world, monster, event), 'blow');
}

function boss(world: World): MonsterState {
  const plain: MonsterState = dummy(world, offset(5, 0));
  const made = must([...world.content.monsters.values()].find((def): boolean => def.boss !== null), 'boss');
  return { ...plain, id: plain.id + 1000, def: made };
}

void test('a push bends the body along the blow and a pull bends it toward the puller', (): void => {
  const world: World = shapeArena([]);
  const monster: MonsterState = dummy(world, offset(3, 0));
  assert.equal(struck(world, monster, 3).x, 1);
  assert.equal(struck(world, monster, 0).x, 1);
  assert.equal(struck(world, monster, -3).x, -1);
  assert.equal(struck(world, monster, -3).pulled, true);
  assert.equal(struck(world, monster, 3).pulled, false);
});

void test('a body the pull cannot move takes it as a blow instead of leaning toward the puller', (): void => {
  const world: World = shapeArena([]);
  assert.equal(struck(world, boss(world), -3).x, 1);
  const huge: MonsterState = { ...dummy(world, offset(4, 0)), radius: world.content.world.recovery.pullSpares };
  assert.equal(struck(world, huge, -3).x, 1);
});
