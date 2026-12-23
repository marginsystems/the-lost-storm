import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { arena, ARENA_CENTRE, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { createSpellTrails, type SpellTrails, throwsLight } from './spell-trails.ts';

const skills: ReadonlyMap<string, SkillDef> = loadContent().skills;

function strandsOf(world: World, trails: SpellTrails, id: string, actor: MonsterState): boolean {
  trails.clear();
  trails.take({ type: 'skill_impact', skill: must(skills.get(id), id), actorId: actor.id, team: 'monster', origin: ARENA_CENTRE, direction: { x: 1, z: 0 }, hits: 1, echo: false }, world);
  trails.update(0.12, false);
  return trails.mesh.visible;
}

void test('claws, clubs and thrown stones are not spells, and fire, storm and hexes are', (): void => {
  for (const id of ['taker_snatch', 'brute_haymaker', 'breaker_fault', 'thrower_stone', 'rat_bite', 'bone_toss', 'mender_needle', 'sentinel_bash', 'stoneling_ram']) assert.ok(!throwsLight(must(skills.get(id), id)), id);
  for (const id of ['storm_bound_slam', 'grave_hex', 'imp_firebolt', 'echo_healing_pulse', 'cinder_pounce', 'keeper_field']) assert.ok(throwsLight(must(skills.get(id), id)), id);
});

void test('the blow of an ordinary enemy throws no strands of light, and the same blow from a boss does', (): void => {
  const world: World = arena(5, loadContent());
  const trails: SpellTrails = createSpellTrails(new Scene());
  const common: MonsterState = place(world, 'unfinished_taker', ARENA_CENTRE);
  const boss: MonsterState = place(world, 'unfinished_colossus', ARENA_CENTRE);
  assert.ok(!strandsOf(world, trails, 'brute_haymaker', common));
  assert.ok(strandsOf(world, trails, 'grave_hex', common));
  assert.ok(strandsOf(world, trails, 'brute_haymaker', boss));
});
