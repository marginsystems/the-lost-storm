import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, dummy, offset, run, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { kill, offenceOf } from '../world/combat.ts';
import { defeatLesson, finishEncounter, observeCombat, phaseLesson, rememberWeapon, tactics } from './echo-experience.ts';
import { learnTactics, personalScore, readEchoMemory } from './echo-memory.ts';

void test('learned spacing rewards the edge of a sword or bolt, never an unreachable strike', (): void => {
  for (const kind of ['blade', 'crossbow'] as const) {
    const reach = kind === 'blade' ? 2 : 10;
    const edge = tactics(5, 4, reach, reach, 0.5, false);
    const memory = learnTactics(undefined, kind, edge, 1);
    assert.ok(personalScore(memory, kind, edge) > 0);
    assert.equal(personalScore(memory, kind, tactics(5, 4, reach + 0.01, reach, 0.5, false)), 0);
  }
});

void test('ranged imitation leaves melee outcomes intact and harm requires an available defender', (): void => {
  const world = shapeArena(['echo_company']);
  cast(world, 0, offset(3, 0));
  run(world, 1);
  const hero = world.player;
  const foe = dummy(world, offset(1, 0));
  const attack = { ...shapeSkill('cleave') };
  rememberWeapon(attack, 'blade');
  const hit = (): void => observeCombat(world, foe, hero, offenceOf(hero), attack, hero.maxLife / 4);
  hit();
  observeCombat(world, hero, foe, { ...offenceOf(hero), from: offset(-10, 0) }, attack, 1);
  for (const fighter of world.minions) {
    fighter.technique = { kind: 'blade', reach: 2, attackEvery: 1, windup: 0.1 };
    fighter.cooldown = fighter.member === 1 ? 1 : 0;
    fighter.actionLeft = 0;
    fighter.pos = offset(fighter.member === 2 ? -6 : 0, 0);
    if (fighter.member === 3) fighter.timeLeft = 0;
    const companion = must(hero.company[fighter.member], 'Echo');
    observeCombat(world, hero, foe, { ...offenceOf(hero), companion, from: hero.pos }, attack, 1);
  }
  hit();
  for (const member of hero.company) finishEncounter(foe, hero, member, false);
  const [ash, pip, vesper, rook] = hero.company.map((member) => must(member.memory, 'memory'));
  assert.ok(ash && pip && pip.habit && pip.habit.guard < 0 && pip.shared.guard > 0 && ash.shared.guard < pip.shared.guard);
  assert.deepEqual(pip, vesper);
  assert.deepEqual(pip, rook);
  assert.deepEqual(readEchoMemory(pip), pip);
  assert.equal(readEchoMemory({ ...pip, habit: { samples: 1, guard: Infinity } })?.habit, undefined);
});

void test('phase and defeat consume fresh attempts once without awarding kill credit', (): void => {
  const world = shapeArena(['echo_company']);
  const hero = world.player;
  const foe = dummy(world, offset(1, 0));
  const companion = must(hero.company[0], 'Ash');
  const attack = { ...shapeSkill('cleave') };
  rememberWeapon(attack, 'blade');
  const fight = (): void => {
    observeCombat(world, hero, foe, { ...offenceOf(hero), companion, from: hero.pos }, attack, 1);
    observeCombat(world, hero, foe, offenceOf(hero), attack, 1);
  };
  fight();
  phaseLesson(world, foe, hero);
  phaseLesson(world, foe, hero);
  assert.equal(companion.memory?.lessons, 1);
  fight();
  const other = dummy(world, offset(2, 0));
  const boss = Array.from(world.content.monsters.values()).find((def) => def.boss !== null);
  const rival = { ...other, def: must(boss, 'boss') };
  world.monsters.push(rival);
  const pip = must(hero.company[1], 'Pip');
  observeCombat(world, hero, rival, { ...offenceOf(hero), companion: pip, from: hero.pos }, attack, 1);
  observeCombat(world, hero, rival, offenceOf(hero), attack, 1);
  kill(world, hero, { x: 1, z: 0 }, foe.id);
  assert.equal(must(companion.memory, 'defeat').lessons, 2);
  assert.equal(pip.memory, undefined);
  finishEncounter(rival, hero, pip, false);
  assert.equal(must(hero.company[1]?.memory, 'other foe').lessons, 1);
  fight();
  defeatLesson(world, hero, foe.id);
  finishEncounter(foe, hero, companion, false);
  assert.equal(must(companion.memory, 'defeat').lessons, 2);
  assert.equal(companion.xp, 0);
  assert.equal(companion.kills, 0);
});

void test('a phase consumes only the selected hit history and keeps earlier contributors for the kill', (): void => {
  const world = shapeArena(['echo_company']);
  const hero = world.player;
  const foe = dummy(world, offset(1, 0));
  const ash = must(hero.company[0], 'Ash');
  const pip = must(hero.company[1], 'Pip');
  const attack = { ...shapeSkill('cleave') };
  rememberWeapon(attack, 'blade');
  observeCombat(world, hero, foe, { ...offenceOf(hero), companion: pip, from: hero.pos }, attack, 1);
  world.time += 5;
  observeCombat(world, hero, foe, { ...offenceOf(hero), companion: ash, from: hero.pos }, attack, 1);
  observeCombat(world, hero, foe, offenceOf(hero), attack, 1);
  phaseLesson(world, foe, hero);
  assert.equal(ash.memory?.lessons, 1);
  assert.equal(pip.memory, undefined);
  finishEncounter(foe, hero, pip, false);
  finishEncounter(foe, hero, ash, false);
  assert.equal(must(hero.company[1]?.memory, 'saved contribution').lessons, 1);
  assert.equal(must(ash.memory, 'phase').lessons, 1);
});
