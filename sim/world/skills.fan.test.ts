import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damageTo, dummy, offset, run, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import type { SkillDef } from '../content/types.ts';
import { resolveSkill } from '../stats.ts';
import type { World, WorldEvent } from './types.ts';

const HAIL: readonly string[] = ['hailfall_scatter', 'hailfall_barrage'];

function loosed(id: string, nodes: readonly string[]): World {
  const world: World = shapeArena([id]);
  const shot: SkillDef = resolveSkill(world.content, shapeSkill(id), nodes);
  world.player.skills[0] = { ...shot, manaCost: 0 };
  return world;
}

function bolts(events: readonly WorldEvent[]): number {
  return events.filter((event: WorldEvent): boolean => event.type === 'projectile_spawn').length;
}

for (const id of ['quarrel', 'ghost_wave']) {
  void test(`the Hailfall places add two bolts to ${id}, and an enemy is struck once by all three`, (): void => {
    const world: World = loosed(id, HAIL);
    const near = dummy(world, offset(1.6, 0));
    const events = run(world, 0.8, [{ type: 'skill', slot: 0, aim: near.pos, targetId: near.id }]);
    assert.equal(bolts(events), 3);
    assert.equal(damageTo(events, near.id).length, 1);
  });
}

function rowHits(nodes: readonly string[]): readonly number[] {
  const world: World = loosed('quarrel', nodes);
  const row = [-1.3, 0, 1.3].map((side: number) => dummy(world, offset(11, side)));
  const events = run(world, 1.2, [{ type: 'skill', slot: 0, aim: offset(11, 0), targetId: null }]);
  return row.map((target): number => damageTo(events, target.id).length);
}

void test('fanned bolts strike the enemies beside the one aimed at, once each', (): void => {
  assert.deepEqual(rowHits([]), [0, 1, 0]);
  assert.deepEqual(rowHits(HAIL), [1, 1, 1]);
});

void test('a Fanned Quarrel, which already strikes once per volley, takes the bolts into its own fan', (): void => {
  const world = shapeArena(['quarrel_fan']);
  const fan = resolveSkill(world.content, shapeSkill('quarrel_fan'), HAIL).delivery;
  assert.ok(fan.type === 'projectile');
  assert.equal(fan.count, 7);
  assert.equal(fan.fan, undefined);
});
