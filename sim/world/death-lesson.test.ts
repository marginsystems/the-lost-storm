import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { BossPhase, BossSkill, Content, MonsterDef, SkillDef } from '../content/types.ts';
import { blowKind } from './death-lesson.ts';
import type { DeathLesson } from './death-lesson.ts';
import { stepWorld } from './step.ts';
import type { FlaskState, MonsterState, World } from './types.ts';

const DT: number = 1 / 60;
const LIMIT: number = 900;
const content: Content = loadContent();

function skill(id: string): SkillDef {
  return must(content.skills.get(id), id);
}

function hurts(def: SkillDef): boolean {
  return def.damage.weaponPercent > 0 || def.damage.flatMax > 0 || def.lifeStrike > 0;
}

function bossSkills(phase: BossPhase): readonly string[] {
  const ids: string[] = phase.skills.map((option: BossSkill): string => option.skill).concat(phase.measure);
  return phase.opener === null ? ids : ids.concat(phase.opener);
}

function lifeFlask(world: World): FlaskState {
  return must(world.player.flasks.find((flask: FlaskState): boolean => flask.def.resource === 'life'), 'a life flask');
}

function fallTo(charges: number, foeLevel: number): DeathLesson {
  const world: World = worldIn(content, 'hall_of_time', 3);
  const found: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.alive), 'a monster');
  const foe: MonsterState = { ...found, level: foeLevel, spawnTime: 0 };
  world.monsters.splice(0, world.monsters.length, foe);
  world.player.stats.lifeRegen = 0;
  world.player.pos = { x: foe.pos.x, z: foe.pos.z + 1.5 };
  world.player.life = 1;
  lifeFlask(world).charges = charges;
  for (let step: number = 0; step < LIMIT && world.player.alive; step += 1) stepWorld(world, [], DT);
  assert.equal(world.player.alive, false);
  return must(must(world.player.death, 'death').lesson, 'lesson');
}

void test('every blow a monster or a boss can kill with has something to teach', (): void => {
  const mute: string[] = [];
  for (const monster of content.monsters.values()) {
    const def: MonsterDef = monster;
    const ids: Set<string> = new Set<string>([def.skill]);
    for (const phase of def.boss?.phases ?? []) for (const id of bossSkills(phase)) ids.add(id);
    for (const id of ids) {
      const known: SkillDef | undefined = content.skills.get(id);
      if (known !== undefined && hurts(known) && blowKind(known) === null) mute.push(`${def.id} ${known.id}`);
    }
  }
  assert.deepEqual(mute, []);
});

void test('the shape of a blow decides what it teaches', (): void => {
  assert.equal(blowKind(skill('reckoner_reckoning')), 'crush');
  assert.equal(blowKind(skill('gate_ring')), 'ring');
  assert.equal(blowKind(skill('reckoner_step')), 'leap');
  assert.equal(blowKind(skill('borrower_cleave')), 'swing');
  assert.equal(blowKind(skill('thrower_stone')), 'shot');
  assert.equal(blowKind(skill('venom_spit')), 'ground');
});

void test('a fall remembers the level of the foe, the level of the hero and whether the life flask still held a drink', (): void => {
  const full: DeathLesson = fallTo(30, 9);
  assert.equal(full.foeLevel, 9);
  assert.equal(full.heroLevel, 1);
  assert.equal(full.drinkLeft, true);
  assert.notEqual(full.blow, null);
  assert.equal(fallTo(0, 9).drinkLeft, false);
});
