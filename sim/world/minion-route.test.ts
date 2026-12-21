import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { distance } from '../math.ts';
import { isWalkable, withBodies } from '../nav/grid.ts';
import { offenceOf } from './combat.ts';
import { callMinions, stepMinions } from './minions.ts';
import type { World } from './types.ts';

const DT = 1 / 60;

function squad(): World {
  const world = shapeArena(['echo_company']);
  const skill = shapeSkill('echo_company');
  assert.ok(skill.delivery.type === 'summon');
  callMinions(world, offenceOf(world.player), skill, skill.delivery, world.player.pos);
  for (const member of world.minions) member.age = 1;
  return world;
}

void test('Echoes go around a wall and stop at their destination', (): void => {
  const world = squad();
  const ash = must(world.minions[0], 'Ash');
  world.minions = [ash];
  ash.pos = offset(-3, 0);
  const goal = offset(3, 0);
  world.grid = withBodies(world.grid, [{ kind: 'capsule', from: offset(0, -1), to: offset(0, 1), radius: 0.5 }]);
  world.minionBrain = () => ({ type: 'move', to: goal, targetId: null });
  let around = false;
  for (let frame = 0; frame < 150; frame += 1) {
    world.time += DT;
    const start = { ...ash.pos };
    stepMinions(world, DT, (): number => 0);
    assert.ok(isWalkable(world.grid, ash.pos.x, ash.pos.z));
    assert.equal(ash.moving, distance(start, ash.pos) > 0);
    if (Math.abs(ash.pos.z - goal.z) > 1.4) around = true;
  }
  assert.ok(around);
  assert.ok(distance(ash.pos, goal) < 0.05);
  assert.equal(ash.moving, false);
});

void test('an unreachable destination does not play a running animation against a wall', (): void => {
  const world = squad();
  const ash = must(world.minions[0], 'Ash');
  world.minions = [ash];
  ash.pos = offset(-3, 0);
  ash.moving = true;
  world.grid = withBodies(world.grid, [{ kind: 'capsule', from: offset(0, -100), to: offset(0, 100), radius: 0.5 }]);
  world.minionBrain = () => ({ type: 'move', to: offset(3, 0), targetId: null });
  stepMinions(world, DT, (): number => 0);
  assert.equal(ash.moving, false);
  assert.deepEqual(ash.pos, offset(-3, 0));
});

void test('separation cannot silently slide a stationary visitor and run-only bodies never slow-jog', (): void => {
  const world = squad();
  world.zone = must(world.content.zones.get('hideout'), 'Hideout');
  world.player.hero = 'woman';
  const pip = must(world.minions[1], 'Pip');
  const ash = must(world.minions[0], 'Ash');
  world.minions = [ash, pip];
  ash.pos = offset(1, 0);
  pip.pos = offset(2.1, 0);
  world.minionBrain = (_world, member) => member === ash ? { type: 'hold', facing: null } : { type: 'move', to: ash.pos, targetId: null };
  stepMinions(world, DT, (): number => 0);
  assert.deepEqual(ash.pos, offset(1, 0));
  assert.equal(ash.moving, false);
  assert.equal(pip.strolling, false);
  stepMinions(world, DT, (): number => 0);
  assert.equal(pip.moving, false);
  world.minions = [pip];
  stepMinions(world, DT, (): number => 0);
  assert.equal(pip.moving, true);
  assert.equal(pip.strolling, false);
});
