import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocateNode } from '../../sim/world/character.ts';
import type { World } from '../../sim/world/types.ts';
import { cast, offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { companyLine } from './company.ts';

void test('two points on Echo teach the company while keeping Static Field', (): void => {
  const world: World = shapeArena([]);
  world.player.skillPoints = 2;
  allocateNode(world, 'echo_forkline');
  allocateNode(world, 'first_echo');
  assert.ok(world.player.learned.includes('static_field'));
  assert.ok(world.player.learned.includes('echo_company'));
});

void test('echoes can stay quiet, joke or cover a wounded hero and never speak after fading', (): void => {
  const world: World = shapeArena(['echo_company']);
  cast(world, 0, offset(3, 0));
  run(world, 1);
  const fighter = must(world.minions[0], 'echo');
  assert.equal(companyLine(world, fighter, 1), null);
  assert.match(companyLine(world, fighter, 0) ?? '', /summoned/);
  world.player.life = 1;
  assert.match(companyLine(world, fighter, 1) ?? '', /Breathe/);
  fighter.timeLeft = 0;
  assert.equal(companyLine(world, fighter, 0), null);
});
