import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idle, onFloor, STAIR_CONTENT, STAIR_STEP, wardensInRow } from '../../test/stair-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import { kill } from './combat.ts';
import { deathLesson } from './death-lesson.ts';
import type { DeathLesson, RunLesson } from './death-lesson.ts';
import { stepHazards } from './hazards.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, PlayerState, World, WorldEvent } from './types.ts';

const NORTH = { x: 0, z: -1 } as const;
const BURST_STEPS: number = 120;
const BURST: SkillDef = must(STAIR_CONTENT.skills.get(must(STAIR_CONTENT.monsterMods.get('volatile')?.deathSkill, 'a last blow')), 'a burst');

function wardenOf(world: World): MonsterState {
  return must(world.monsters.find((monster: MonsterState): boolean => monster.id === world.runTrial?.wardenId), 'a warden');
}

function blowOn(world: World, hero: PlayerState): Extract<WorldEvent, { readonly type: 'damage' }> {
  return { type: 'damage', targetId: hero.id, sourceId: wardenOf(world).id, targetTeam: 'player', amount: hero.maxLife * 0.5, crit: false, killed: true, pos: hero.pos, direction: NORTH, skill: BURST, burn: false, shoveGraced: false };
}

function cleared(count: number): World {
  const world: World = onFloor(60);
  wardensInRow(world, count);
  stepHazards(world, STAIR_STEP);
  world.player.invulnerable = 0;
  world.events = [];
  return world;
}

function lessonFor(world: World, hero: PlayerState): RunLesson | null {
  return must(deathLesson(world, hero, blowOn(world, hero), wardenOf(world)), 'a lesson').run ?? null;
}

void test('a fall after the Warden is beaten says that the hoard is lost, and the same step takes it', (): void => {
  const world: World = cleared(3);
  assert.equal(world.run.active, null);
  kill(world, world.player, NORTH);
  const run: RunLesson = must(lessonFor(world, world.player), 'a run lesson');
  assert.deepEqual([run.hoardLost, run.cost, run.late, run.law], [true, 0, false, null]);
  assert.deepEqual(run.powers, wardenOf(world).def.mods);
  assert.ok(idle(world).some((event: WorldEvent): boolean => event.type === 'hoard_lost' && event.why === 'fell'));
});

void test('the last blow of a Warden that bursts tells the fallen hero of the lost hoard', (): void => {
  const world: World = cleared(3);
  assert.ok(wardenOf(world).def.mods.includes('volatile'));
  world.player.pos = { ...wardenOf(world).pos };
  const lost: WorldEvent[] = [];
  for (let step: number = 0; step < BURST_STEPS && world.player.alive; step += 1) {
    world.player.life = 1;
    lost.push(...stepWorld(world, [], STAIR_STEP));
  }
  assert.equal(world.player.death?.skill, BURST.name);
  const lesson: DeathLesson = must(world.player.death.lesson, 'a lesson');
  assert.equal(must(lesson.run, 'a run lesson').hoardLost, true);
  assert.ok(lost.some((event: WorldEvent): boolean => event.type === 'hoard_lost' && event.why === 'fell'));
});

void test('a fall after the first Warden, with no hoard to lose, has nothing to say about one', (): void => {
  const world: World = cleared(1);
  assert.equal(lessonFor(world, world.player), null);
});

void test('a guest who falls after the Warden is beaten is told of no loss', (): void => {
  const world: World = cleared(3);
  const guest: PlayerState = { ...world.player, id: world.nextId };
  assert.equal(lessonFor(world, guest), null);
});
