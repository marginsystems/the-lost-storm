import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocateNode } from '../../sim/world/character.ts';
import type { World } from '../../sim/world/types.ts';
import { cast, offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { listenToCompany } from './company-mind.ts';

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
  const strikes: Set<number> = new Set([fighter.id]);
  world.minions = [fighter];
  const quiet = listenToCompany((): number => 0.2);
  assert.equal(quiet(world, strikes), null);
  assert.equal(listenToCompany((): number => 0)(world, strikes)?.cue, 'secret');
  world.player.life = 1;
  assert.equal(quiet(world, new Set())?.cue, 'guard');
  fighter.timeLeft = 0;
  assert.equal(listenToCompany()(world, strikes), null);
});

void test('a fresh blink during another remark still gets a response if it remains relevant', (): void => {
  const world: World = shapeArena(['echo_company']);
  cast(world, 0, offset(3, 0));
  run(world, 1);
  const listen = listenToCompany((): number => 0.99);
  const first = must(world.minions[0], 'first');
  assert.equal(listen(world, new Set([first.id]))?.cue, 'attack');
  run(world, 5);
  for (const fighter of world.minions) fighter.recalledAt = world.time;
  assert.equal(listen(world, new Set()), null);
  run(world, 0.6);
  assert.equal(listen(world, new Set())?.member.id, 'pip');
  run(world, 5.6);
  assert.equal(listen(world, new Set()), null);
});
