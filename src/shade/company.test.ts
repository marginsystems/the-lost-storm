import { learnTactics } from '../../sim/rl/echo-memory.ts';
import { tactics } from '../../sim/rl/echo-experience.ts';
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

void test('visitors stroll, pause and share one secret across the company', (): void => {
  const world = shapeArena(['echo_company']);
  world.zone = must(world.content.zones.get('hideout'), 'hideout');
  cast(world, 0, offset(1, 0));
  const listen = listenToCompany();
  const walking = new Set<number>();
  const resting = new Set<number>();
  const remarks: string[] = [];
  run(world, 5);
  for (let tick = 0; tick < 120; tick += 1) {
    run(world, 0.25);
    for (const fighter of world.minions) {
      if (fighter.moving && fighter.strolling === true) walking.add(fighter.id);
      if (!fighter.moving) resting.add(fighter.id);
    }
    const remark = listen(world, new Set<number>());
    if (remark !== null) remarks.push(remark.cue);
  }
  assert.equal(walking.size, 4);
  assert.equal(resting.size, 4);
  assert.deepEqual(remarks, ['secret']);
});

void test('a sustained new habit earns a remark once, without replay on reload', (): void => {
  const world = shapeArena(['echo_company']);
  cast(world, 0, offset(3, 0));
  run(world, 1);
  const member = must(world.player.company[0], 'Ash');
  const listen = listenToCompany();
  const strikes = new Set<number>();
  assert.equal(listen(world, strikes), null);
  for (let i = 1; i <= 6; i++) {
    member.memory = learnTactics(member.memory, 'blade', tactics(1, 2, 1, 2, 0, true), 1, 1);
    assert.equal(listen(world, strikes)?.cue, i === 6 ? 'close' : undefined);
  }
  world.time += 20;
  assert.equal(listen(world, strikes), null);
  assert.equal(listenToCompany()(world, strikes), null);
  for (let i = 0; i < 10; i++) member.memory = learnTactics(member.memory, 'blade', tactics(1, 2, 1, 2, 0, true), 1, -1);
  assert.equal(listen(world, strikes), null);
  world.time += 30;
  assert.equal(listen(world, strikes)?.cue, 'far');
});
