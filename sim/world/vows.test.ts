import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import { runTableProblems } from '../content/parse-run-table.ts';
import type { Content, PowerTrigger, PowerTriggerDef } from '../content/types.ts';
import type { DeepVow, VowTier } from '../content/vow-types.ts';
import { liveCharacterSheet } from '../character-sheet.ts';
import { firePowers } from '../powers.ts';
import { readSave, toSave } from '../save.ts';
import { stepBurns } from './burn.ts';
import { applyHit } from './combat.ts';
import { createWorld } from './create.ts';
import { handleCommand } from './player.ts';
import { endRun, maxUnlockedDepth } from './run-state.ts';
import { setOut } from './run-table.ts';
import { spawnMonster } from './spawn.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, World } from './types.ts';
import { openedBy, openTiers, swornVows } from './vow-rules.ts';
import { swear, VOW } from './vows.ts';

const content: Content = loadContent();
const GROUND: string = 'under_hall';
const STEP: number = 0.05;
const TIERS: readonly VowTier[] = must(content.runTable.vows, 'vows');

function atTable(bestDepth: number): World {
  const world: World = worldIn(content, content.world.town, 4);
  world.player.level = 80;
  world.player.waypoints.push(GROUND);
  world.player.gold = 100000;
  world.run.bestDepth = bestDepth;
  world.run.clears = bestDepth;
  sit(world);
  return world;
}

function sit(world: World): void {
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
}

function inDescent(vows: readonly string[]): World {
  const world: World = atTable(80);
  for (const vow of vows) assert.ok(swear(world, vow), vow);
  setOut(world, { zone: GROUND, depth: 1, pins: [] });
  world.monsters = [];
  stepWorld(world, [], STEP);
  return world;
}

function foe(world: World, damage: number): MonsterState {
  const def = { ...must(content.monsters.get('wolf'), 'wolf'), damageMin: damage, damageMax: damage };
  return spawnMonster(world, def, 1, { x: world.player.pos.x + 1, z: world.player.pos.z }, { summonerId: null, scatter: 0, revived: false, level: 1 });
}

function bite(world: World, by: MonsterState): void {
  applyHit(world, {
    sourceId: by.id, team: 'monster', faction: by.def.faction, damageMin: by.def.damageMin, damageMax: by.def.damageMax, damagePercent: 0, critChance: 0, critMultiplier: 1,
  }, world.player, must(content.skills.get(by.def.skill), 'bite'), { x: 1, z: 0 });
}

function vowNamed(id: string): DeepVow {
  return must(TIERS.flatMap((tier: VowTier): readonly DeepVow[] => tier.choices).find((vow: DeepVow): boolean => vow.id === id), id);
}

function problemsWith(vows: readonly VowTier[]): readonly string[] {
  return runTableProblems({ ...content, runTable: { ...content.runTable, vows } });
}

void test('the table offers a choice of three vows at Depth 60, 70 and 80, and the data reads cleanly', (): void => {
  assert.deepEqual(TIERS.map((tier: VowTier): readonly number[] => [tier.depth, tier.choices.length]), [[60, 3], [70, 3], [80, 3]]);
  assert.deepEqual(runTableProblems(content), []);
});

void test('the content check names a vow that does nothing, an unknown skill, a lone choice, a repeat and tiers out of order', (): void => {
  const bell: DeepVow = vowNamed('vow_bell');
  const cup: DeepVow = vowNamed('vow_cup');
  const idle: DeepVow = { ...cup, triggers: [] };
  const lost: DeepVow = { ...bell, triggers: [{ ...must(bell.triggers[0], 'trigger'), effect: { type: 'cast', skill: 'nowhere', at: 'caster' } }] };
  assert.deepEqual(problemsWith([{ id: 'a', depth: 60, choices: [idle, bell] }]), ['vow vow_cup does nothing']);
  assert.deepEqual(problemsWith([{ id: 'a', depth: 60, choices: [cup, lost] }]), ['vow vow_bell casts unknown skill nowhere']);
  assert.deepEqual(problemsWith([{ id: 'a', depth: 101, choices: [cup] }]), ['vow tier a opens below the last depth', 'vow tier a leaves nothing to choose']);
  assert.deepEqual(problemsWith([{ id: 'a', depth: 60, choices: [cup, cup] }]), ['run table lists a vow twice']);
  assert.deepEqual(problemsWith([{ id: 'a', depth: 70, choices: [cup, bell] }, { id: 'b', depth: 60, choices: [vowNamed('vow_open_hand'), vowNamed('vow_shut_gate')] }]), ['vow tier b must open deeper than the tier before it']);
});

void test('the content check reads a vow trigger as strictly as an item trigger, and a share of life counts as a restore', (): void => {
  const cup: DeepVow = vowNamed('vow_cup');
  const quick: DeepVow = vowNamed('vow_quick_foot');
  const breath: DeepVow = vowNamed('vow_breath');
  const problemsOf = (vow: DeepVow): readonly string[] => problemsWith([{ id: 'a', depth: 60, choices: [cup, vow] }]);
  const trigger: PowerTriggerDef = must(quick.triggers[0], 'trigger');
  assert.deepEqual(problemsOf({ ...quick, triggers: [{ ...trigger, skill: { type: 'skill', skill: 'nowhere' } }] }), ['vow vow_quick_foot names unknown skill nowhere']);
  assert.deepEqual(problemsOf({ ...quick, triggers: [{ ...trigger, every: 1.5 }] }), ['vow vow_quick_foot fires every 1.5, which is not a whole count']);
  assert.deepEqual(problemsOf(breath), []);
  assert.deepEqual(problemsOf({ ...breath, triggers: [{ ...must(breath.triggers[0], 'trigger'), effect: { type: 'restore', life: 0, mana: 0, lifeShare: 0 } }] }), ['vow vow_breath restores nothing']);
});

void test('a tier opens with the first clear of its depth and never before', (): void => {
  assert.deepEqual(openTiers(content, { bestDepth: 59 }), []);
  assert.equal(openTiers(content, { bestDepth: 79 }).length, 2);
  assert.equal(openedBy(content, 58, 61)?.depth, 60);
  assert.equal(openedBy(content, 60, 69), null);
  const early: World = atTable(59);
  assert.equal(swear(early, 'vow_breath'), false);
  assert.equal(early.run.vows, undefined);
});

void test('one vow a tier: a second choice takes the place of the first, for free and only at the table', (): void => {
  const world: World = atTable(70);
  handleCommand(world, world.player, { type: 'swear', vow: 'vow_breath' });
  handleCommand(world, world.player, { type: 'swear', vow: 'vow_long_fight' });
  handleCommand(world, world.player, { type: 'swear', vow: 'vow_bell' });
  assert.deepEqual(swornVows(content, world.run).map((vow: DeepVow): string => vow.id), ['vow_bell', 'vow_long_fight']);
  world.service = null;
  assert.equal(swear(world, 'vow_cup'), false);
});

void test('a vow works in a Descent and nowhere else', (): void => {
  const world: World = atTable(80);
  const before: number = world.player.stats.critChance;
  assert.ok(swear(world, 'vow_open_hand'));
  stepWorld(world, [], STEP);
  assert.equal(world.player.stats.critChance, before);
  sit(world);
  setOut(world, { zone: GROUND, depth: 1, pins: [] });
  stepWorld(world, [], STEP);
  assert.ok(world.player.stats.critChance > before);
  endRun(world, 'left');
  stepWorld(world, [], STEP);
  assert.equal(world.player.stats.critChance, before);
});

void test('the vow of breath heals a share of life at its hit and never before, the vow of the cup fills every flask at its blow', (): void => {
  const breath: PowerTriggerDef = must(vowNamed('vow_breath').triggers[0], 'breath');
  const cup: PowerTriggerDef = must(vowNamed('vow_cup').triggers[0], 'cup');
  assert.ok(breath.effect.type === 'restore' && cup.effect.type === 'flask');
  const skill = must(content.skills.get('cleave'), 'cleave');
  const healed: World = inDescent(['vow_breath']);
  const half: number = healed.player.maxLife / 2;
  healed.player.life = half;
  const answer = (world: World, on: PowerTrigger, times: number): void => {
    for (let done: number = 0; done < times; done += 1) firePowers(world, world.player, { on, skill, target: null, at: world.player.pos });
  };
  answer(healed, breath.on, breath.every - 1);
  assert.equal(healed.player.life, half);
  answer(healed, breath.on, 1);
  assert.ok(Math.abs(healed.player.life - half - healed.player.maxLife * must(breath.effect.lifeShare, 'share')) < 1);
  const filled: World = inDescent(['vow_cup']);
  for (const flask of filled.player.flasks) flask.charges = 0;
  answer(filled, cup.on, cup.every);
  const charges: number = cup.effect.charges;
  assert.ok(filled.player.flasks.length > 0 && filled.player.flasks.every((flask): boolean => flask.charges === charges));
});

void test('the vow to stand again turns one deadly blow a Descent, also across a reload', (): void => {
  const world: World = inDescent(['vow_stand_again']);
  const wolf: MonsterState = foe(world, world.player.maxLife * 1000);
  world.player.invulnerable = 0;
  bite(world, wolf);
  assert.ok(world.player.alive);
  assert.equal(world.player.life, Math.round(world.player.maxLife * vowNamed('vow_stand_again').standsUp));
  assert.ok(world.player.invulnerable >= VOW.grace);
  assert.ok(world.events.some((event): boolean => event.type === 'stood_again'));
  const reloaded: World = createWorld(content, { save: must(readSave(content, toSave(world)), 'save'), seed: 9, opening: false });
  assert.equal(reloaded.run.stood, true);
  world.player.invulnerable = 0;
  bite(world, wolf);
  assert.equal(world.player.alive, false);
});

void test('the last stand holds against a burn as well', (): void => {
  const world: World = inDescent(['vow_stand_again']);
  const wolf: MonsterState = foe(world, 1);
  const skill = must([...content.skills.values()].find((entry): boolean => entry.burn !== null), 'a skill that burns');
  world.player.invulnerable = 0;
  world.player.burn = { source: 'test', skill, offence: { sourceId: wolf.id, team: 'monster', faction: wolf.def.faction, damageMin: 1, damageMax: 1, damagePercent: 0, critChance: 0, critMultiplier: 1 }, perTick: world.player.maxLife * 10, ticksLeft: 1, tickLeft: 0 };
  stepBurns(world, STEP);
  assert.ok(world.player.alive);
  assert.equal(world.run.stood, true);
});

void test('the character sheet counts a vow in a Descent and names it', (): void => {
  const world: World = inDescent(['vow_open_hand']);
  const sheet = liveCharacterSheet(world);
  assert.ok(sheet.bonuses.some((bonus): boolean => bonus.text.startsWith(vowNamed('vow_open_hand').name)));
  world.player.powers.sworn = [];
  assert.notDeepEqual(liveCharacterSheet(world).figures.critChance, sheet.figures.critChance);
});

void test('a new Descent gives the last stand back', (): void => {
  const world: World = inDescent(['vow_stand_again']);
  world.run.stood = true;
  endRun(world, 'left');
  assert.equal(world.run.stood, undefined);
});

void test('a save keeps the vows it may hold and drops the rest', (): void => {
  const world: World = atTable(70);
  assert.ok(swear(world, 'vow_cup'));
  const save = toSave(world);
  assert.deepEqual(must(readSave(content, save), 'save').run.vows, ['vow_cup']);
  const forged = { ...save, run: { ...save.run, vows: ['vow_open_hand', 'vow_cup', 'vow_breath', 'nothing', 4] } };
  assert.deepEqual(must(readSave(content, forged), 'forged').run.vows, ['vow_breath']);
  assert.equal(maxUnlockedDepth(content, world.run), 71);
});
