import assert from 'node:assert/strict';
import { test } from 'node:test';
import { made, played, roundTrip } from '../../test/save-support.ts';
import { dummy, offset, run, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { companyCopy, companyStats } from '../company.ts';
import { memberSave, parseSaveText, toSave } from '../save.ts';
import { applyHit, offenceOf } from '../world/combat.ts';
import { createWorld } from '../world/create.ts';
import { callMinions } from '../world/minions.ts';
import { joinParty } from '../world/party-join.ts';
import type { MonsterState, PlayerState, World } from '../world/types.ts';
import { learnTactics, personalScore, readEchoMemory } from './echo-memory.ts';
import { tactics } from './echo-experience.ts';

function summon(world: World, hero: PlayerState, count: number): void {
  const skill = shapeSkill('echo_company');
  assert.ok(skill.delivery.type === 'summon');
  for (const [i, member] of hero.company.entries()) member.gear.weapon = made('worn_crossbow', 'common', i + 1);
  callMinions(world, offenceOf(hero), skill, { ...skill.delivery, count }, hero.pos);
}

function finish(world: World, hero: PlayerState, target: MonsterState): void {
  target.life = 1;
  applyHit(world, offenceOf(hero), target, shapeSkill('cleave'), { x: 1, z: 0 });
  assert.equal(target.alive, false);
}

void test('all four learn separately on a shared kill, preserving weights across save and reload', (): void => {
  const world = shapeArena(['echo_company']);
  const enemy = dummy(world, offset(7, 0));
  summon(world, world.player, 4);
  run(world, 3);
  assert.ok(world.player.company.every((member): boolean => member.memory === undefined && member.damage > 0));
  finish(world, world.player, enemy);
  const saveWorld = played();
  saveWorld.player.company = companyCopy(world.player.company);
  const save = roundTrip(saveWorld);
  const restored = createWorld(saveWorld.content, { seed: 3, save });
  const memories = restored.player.company.map((member) => member.memory);
  assert.ok(memories.every((memory): boolean => memory?.lessons === 1 && memory.weapons.crossbow !== undefined));
  assert.deepEqual(memories, world.player.company.map((member) => member.memory));
  const values = memories.map((memory) => must(memory, 'learned tactics'));
  assert.equal(new Set(values.map((memory) => JSON.stringify(memory.shared))).size, 4);
  assert.equal(new Set(values.map((memory) => JSON.stringify(memory.weapons.crossbow))).size, 4);
  const ash = must(values[0], 'Ash');
  const others = structuredClone(values.slice(1));
  const snapshot = structuredClone(save.company);
  ash.shared.near = 1;
  must(ash.weapons.crossbow, 'crossbow').flank = -1;
  assert.deepEqual(values.slice(1), others);
  assert.deepEqual(save.company, snapshot);
});

void test('a party member trains only their own contributing Echo, including after a weapon swap', (): void => {
  const world = shapeArena(['echo_company']);
  const friend = joinParty(world, null, offset(0, 1));
  const enemy = dummy(world, offset(7, 0));
  summon(world, friend, 1);
  summon(world, world.player, 1);
  run(world, 2);
  const ash = must(friend.company[0], 'Ash');
  assert.ok(ash.damage > 0 && (world.player.company[0]?.damage ?? 0) > 0);
  ash.gear.weapon = made('rusted_blade', 'common', 1);
  finish(world, friend, enemy);
  assert.equal(ash.memory?.lessons, 1);
  assert.equal(ash.memory.weapons.blade, undefined);
  assert.ok(ash.memory.weapons.crossbow);
  assert.ok(friend.company.slice(1).every((other): boolean => other.memory === undefined));
  assert.ok(world.player.company.every((member): boolean => member.memory === undefined));
  const base = played();
  const save = memberSave(world, friend, toSave(base));
  const rejoined = joinParty(world, must(parseSaveText(base.content, JSON.stringify(save)), 'member save'), offset(-1, 0));
  assert.deepEqual(rejoined.company[0]?.memory, ash.memory);
  assert.notEqual(rejoined.company[0].memory, ash.memory);
});

void test('player attack distance produces opposite preferences, and new experience can reverse them', (): void => {
  const world = shapeArena(['echo_company']);
  summon(world, world.player, 1);
  const ash = must(world.player.company[0], 'Ash');
  const stats = companyStats(world.content, ash);
  const train = (range: number): void => {
    const enemy = dummy(world, offset(7, 0));
    run(world, 2);
    world.player.pos = offset(7 - range, 0);
    finish(world, world.player, enemy);
    world.player.pos = offset(0, 0);
  };
  train(1);
  const first = must(ash.memory, 'first lesson');
  assert.ok((first.habit?.guard ?? 0) > 0);
  train(10);
  train(10);
  assert.ok((must(ash.memory, 'latest').habit?.guard ?? 0) < 0);
  assert.ok((first.habit?.guard ?? 0) > 0);
  assert.deepEqual(companyStats(world.content, { ...ash, xp: 0 }), stats);
});

void test('malformed or legacy learning data cannot poison a character or change stats', (): void => {
  const world = played();
  const ash = must(world.player.company[0], 'Ash');
  ash.xp = 40;
  const action = tactics(1, 2, 3, 8, 0, true);
  let memory = learnTactics(undefined, 'staff', action, 1);
  for (let i = 0; i < 300; i += 1) memory = learnTactics(memory, 'staff', action, 1);
  const novice = personalScore({ ...memory, lessons: 1 }, 'staff', action);
  const experienced = personalScore({ ...memory, lessons: 100 }, 'staff', action);
  const veteran = personalScore(memory, 'staff', action);
  assert.ok(novice > 0 && experienced > novice && veteran > experienced && veteran <= 0.35);
  assert.ok(personalScore({ ...memory, lessons: 1000000 }, 'staff', action) <= 0.35);
  assert.ok(personalScore(memory, 'staff', action) > personalScore(memory, 'axe', action));
  const switched = learnTactics(memory, 'axe', action, -1);
  assert.deepEqual(switched.weapons.staff, memory.weapons.staff);
  assert.equal(readEchoMemory({ ...memory, version: 2 }), undefined);
  assert.equal(readEchoMemory({ ...memory, shared: { ...memory.shared, near: Infinity } }), undefined);
  const raw = toSave(world);
  for (const bad of [undefined, null, { ...memory, lessons: -1 }, { ...memory, shared: { ...memory.shared, guard: 10 } }]) {
    const loaded = must(parseSaveText(world.content, JSON.stringify({ ...raw, company: [{ ...ash, memory: bad }] })), 'save');
    assert.equal(loaded.company[0]?.memory, undefined);
    assert.equal(loaded.company[0]?.xp, 40);
  }
});

void test('kiting between Echo hits supplies experience while passive summons do not', (): void => {
  for (const moving of [false, true]) {
    const world = shapeArena(['echo_company']);
    summon(world, world.player, 1);
    const enemy = dummy(world, offset(7, 0));
    run(world, 1.3);
    const ash = must(world.player.company[0], 'Ash');
    assert.ok(ash.damage > 0);
    if (moving) world.player.pos = offset(-2, 0);
    enemy.life = 1;
    run(world, 1.5);
    assert.equal(enemy.alive, false);
    assert.equal(ash.memory?.lessons, moving ? 1 : undefined);
  }
});

void test('a finishing bolt in flight trains the crossbow after Ash switches to a sword', (): void => {
  const world = shapeArena(['echo_company']);
  summon(world, world.player, 1);
  const ash = must(world.player.company[0], 'Ash');
  const enemy = dummy(world, offset(7, 0));
  applyHit(world, offenceOf(world.player), enemy, shapeSkill('cleave'), { x: 1, z: 0 });
  enemy.life = 1;
  const fighter = must(world.minions[0], 'fighter');
  fighter.pos = offset(0, 0);
  fighter.facing = Math.PI / 2;
  run(world, fighter.def.rise + fighter.attack.windup + 0.08);
  assert.equal(world.projectiles[0]?.companionId, ash.id);
  ash.gear.weapon = made('rusted_blade', 'common', 1);
  run(world, 0.6);
  assert.equal(enemy.alive, false);
  assert.ok(ash.memory?.weapons.crossbow);
  assert.equal(ash.memory.weapons.blade, undefined);
});
