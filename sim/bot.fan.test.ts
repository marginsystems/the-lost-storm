import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, arena, place } from '../test/arena-support.ts';
import { faceAt } from '../test/facing-support.ts';
import { offset, shapeSkill } from '../test/shape-support.ts';
import { botInDanger } from './bot.ts';
import type { SkillDef } from './content/types.ts';
import { startSkill } from './world/skills.ts';
import type { MonsterState, World } from './world/types.ts';

function threatened(fan: number): boolean {
  const world: World = arena(27);
  const monster: MonsterState = place(world, 'test_brute', offset(-9, 0));
  faceAt(monster, ARENA_CENTRE);
  const shot: SkillDef = shapeSkill('quarrel');
  assert.ok(shot.delivery.type === 'projectile');
  startSkill(world, monster, { ...shot, windup: 0.5, delivery: { ...shot.delivery, fan } }, { x: 1, z: 0 });
  assert.equal(botInDanger(world, offset(0, 0)), true);
  return botInDanger(world, offset(1, 2.1));
}

void test('the bot reads the lanes of a fanned shot beside its middle one', (): void => {
  assert.equal(threatened(0), false);
  assert.equal(threatened(4), true);
});
