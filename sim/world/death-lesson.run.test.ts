import assert from 'node:assert/strict';
import { test } from 'node:test';
import { idle, onFloor, STAIR_CONTENT, wardensInRow } from '../../test/stair-support.ts';
import { must, worldIn } from '../../test/support.ts';
import type { MonsterModDef } from '../content/combat-types.ts';
import type { SkillDef } from '../content/types.ts';
import { kill } from './combat.ts';
import { deathLesson } from './death-lesson.ts';
import type { DeathLesson, RunLesson } from './death-lesson.ts';
import { lawAt } from './depth-law.ts';
import { modsNamed, withMods } from './elites.ts';
import { LADDER, runElapsed } from './run-state.ts';
import { takeStair } from './run-stair.ts';
import type { MonsterState, PlayerState, World, WorldEvent } from './types.ts';

type Blow = Extract<WorldEvent, { readonly type: 'damage' }>;

const POWERS: readonly string[] = ['hulking', 'brutal', 'smouldering'];
const SWING: SkillDef = must(STAIR_CONTENT.skills.get('borrower_cleave'), 'a swing');
const NORTH = { x: 0, z: -1 } as const;

function foeIn(world: World): MonsterState {
  const found: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.alive), 'a monster');
  const mods: MonsterModDef[] = modsNamed(world.content.monsterMods, POWERS);
  return { ...found, def: withMods({ ...found.def, mods: [] }, mods) };
}

function blowOf(foe: MonsterState, hero: PlayerState, share: number): Blow {
  return { type: 'damage', targetId: hero.id, sourceId: foe.id, targetTeam: 'player', amount: hero.maxLife * share, crit: false, killed: true, pos: hero.pos, direction: NORTH, skill: SWING, burn: false, shoveGraced: false };
}

function lessonIn(world: World, share: number = 0.25): DeathLesson {
  const foe: MonsterState = foeIn(world);
  return must(deathLesson(world, world.player, blowOf(foe, world.player, share), foe), 'a lesson');
}

function runOf(world: World, share: number = 0.25): RunLesson {
  return must(lessonIn(world, share).run, 'a run lesson');
}

void test('a fall outside a run has nothing to say about a run', (): void => {
  assert.equal(lessonIn(worldIn(STAIR_CONTENT, 'under_hall', 3)).run, null);
});

void test('a fall in a run names the powers of the killer, the law of the depth and the share of life the blow took', (): void => {
  const run: RunLesson = runOf(onFloor(45));
  assert.deepEqual(run.powers, POWERS);
  assert.equal(run.law, must(lawAt(STAIR_CONTENT, 45), 'a law').id);
  assert.ok(Math.abs(run.share - 0.25) < 1e-9);
  assert.equal(run.cost, LADDER.death);
  assert.equal(run.late, false);
});

void test('a depth above the first law has none to name, and a killer that is gone has no powers', (): void => {
  const world: World = onFloor(5);
  assert.equal(runOf(world).law, null);
  const foe: MonsterState = foeIn(world);
  const gone: DeathLesson = must(deathLesson(world, world.player, blowOf(foe, world.player, 0.2), undefined), 'a lesson');
  assert.deepEqual(must(gone.run, 'a run lesson').powers, []);
});

void test('a fall that empties the clock says so', (): void => {
  const world: World = onFloor(45);
  world.run.elapsed = LADDER.limit;
  assert.equal(runOf(world).late, true);
});

void test('the hoard counts as lost only when it holds something, and the step after the fall does take it', (): void => {
  const first: World = onFloor(60);
  assert.equal(runOf(first).hoardLost, false);
  const world: World = onFloor(60);
  wardensInRow(world, 3);
  takeStair(world);
  const foe: MonsterState = foeIn(world);
  const before: number = runElapsed(world.run);
  world.player.invulnerable = 0;
  world.events = [];
  kill(world, world.player, NORTH);
  assert.equal(runElapsed(world.run), before + LADDER.death);
  assert.equal(must(must(deathLesson(world, world.player, blowOf(foe, world.player, 0.2), foe), 'a lesson').run, 'a run lesson').hoardLost, true);
  assert.ok(idle(world).some((event: WorldEvent): boolean => event.type === 'hoard_lost' && event.why === 'fell'));
});
