import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startSkill, stepAction } from '../../sim/world/skills.ts';
import { dummy, offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { poseOf } from './actor-pose.ts';

void test('the Reckoner leaves the ground during its actual travel and lands as recovery begins', (): void => {
  const world = shapeArena([]);
  const attacker = dummy(world, offset(0, -6));
  const skill = shapeSkill('reckoner_step');
  const air: number = must(skill.leap, 'leap').airTime;
  attacker.facing = 0;
  startSkill(world, attacker, skill, { x: 0, z: 6 });
  assert.ok(must(poseOf(attacker, null).leap, 'winding up') < 0);
  stepAction(world, attacker, skill.windup - air / 2);
  assert.ok(Math.abs(must(poseOf(attacker, null).leap, 'jumping') - 0.5) < 1e-6);
  stepAction(world, attacker, air / 2 + 1e-5);
  assert.equal(poseOf(attacker, null).leap, undefined);
});
