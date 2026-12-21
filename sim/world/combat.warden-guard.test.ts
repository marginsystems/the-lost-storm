import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, ARENA_CENTRE, ARENA_CONTENT, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { applyHit, guardOutcome, guardRaised, offenceOf } from './combat.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, World, WorldEvent } from './types.ts';

const DT: number = 1 / 60;
const heavy: SkillDef = must(ARENA_CONTENT.skills.get('test_heavy'), 'heavy');

function warden(): { readonly world: World; readonly target: MonsterState; readonly front: Vec2 } {
  const world: World = arena(3);
  const target: MonsterState = place(world, 'test_brute', { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z + 3 });
  target.facing = Math.atan2(world.player.pos.x - target.pos.x, world.player.pos.z - target.pos.z);
  target.aggro = true;
  world.runTrial = { zone: world.zone.id, depth: 1, progress: 0, goal: 10, wardenId: target.id, wardenName: null, cleared: false };
  world.player.life = 1e9;
  world.player.maxLife = 1e9;
  const gap: number = distance(world.player.pos, target.pos);
  return { world, target, front: { x: (target.pos.x - world.player.pos.x) / gap, z: (target.pos.z - world.player.pos.z) / gap } };
}

void test('a broken guard on a stagger bar monster stays open for the break time without freezing it', (): void => {
  const { world, target, front } = warden();
  const breakTime: number = must(target.def.guard, 'guard').breakTime;
  assert.equal(guardOutcome(target, heavy, front), 'broken');
  applyHit(world, offenceOf(world.player), target, heavy, front);
  assert.equal(target.stagger, 0);
  assert.ok(target.recovery.buildup > 0);
  assert.equal(guardRaised(target), false);
  let acted: boolean = false;
  let elapsed: number = 0;
  while (elapsed < breakTime - 0.1) {
    const events: readonly WorldEvent[] = stepWorld(world, [], DT);
    elapsed += DT;
    if (events.some((event: WorldEvent): boolean => event.type === 'skill_start' && event.actorId === target.id)) acted = true;
    assert.equal(target.stagger, 0);
  }
  assert.ok(acted || target.action !== null);
  while (elapsed < breakTime + 0.2) {
    stepWorld(world, [], DT);
    elapsed += DT;
  }
  assert.ok((target.recovery.guardOpen ?? 0) <= 0);
});

void test('heavy hits every break time never stop a warden from acting', (): void => {
  const { world, target, front } = warden();
  const breakTime: number = must(target.def.guard, 'guard').breakTime;
  let starts: number = 0;
  for (let hit: number = 0; hit < 3; hit += 1) {
    applyHit(world, offenceOf(world.player), target, heavy, front);
    for (let step: number = 0; step < Math.round((breakTime + 0.2) / DT); step += 1) {
      const events: readonly WorldEvent[] = stepWorld(world, [], DT);
      if (events.some((event: WorldEvent): boolean => event.type === 'skill_start' && event.actorId === target.id)) starts += 1;
    }
  }
  assert.ok(starts > 0);
});
