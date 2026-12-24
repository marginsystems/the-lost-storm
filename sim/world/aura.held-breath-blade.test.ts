import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveCharacterSheet } from '../character-sheet.ts';
import { ARENA_CONTENT, arena } from '../../test/arena-support.ts';
import { run } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import { buffMods } from '../powers.ts';
import { placeArea } from './areas.ts';
import { refreshPlayer } from './character.ts';
import { offenceOf } from './combat.ts';
import type { ItemInstance, World } from './types.ts';

const HASTE = 0.25;
const BREATH: SkillDef = must(ARENA_CONTENT.skills.get('held_breath'), 'held_breath');

function weapon(base: string): ItemInstance {
  return { uid: 9001, base, rarity: 'common', level: 1, affixes: [], ledger: null };
}

function wielding(base: string | null): World {
  const world: World = arena(3, ARENA_CONTENT);
  world.player.equipped.weapon = base === null ? null : weapon(base);
  refreshPlayer(world);
  return world;
}

function breathe(world: World): void {
  placeArea(world, offenceOf(world.player), BREATH, world.player.pos);
}

function near(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} against ${expected}`);
}

function starter(group: string): string {
  return must(ARENA_CONTENT.chart.weaponGroups.find((entry): boolean => entry.id === group), group).starter;
}

void test('a blade attacks 25% faster while Held Breath stands, and as before when it ends', (): void => {
  const world: World = wielding(starter('blade'));
  assert.equal(world.player.wielding, 'blade');
  const speed: number = world.player.stats.attackSpeed;
  breathe(world);
  near(world.player.stats.attackSpeed, speed + HASTE);
  run(world, 21);
  assert.equal(world.areas.length, 0);
  near(world.player.stats.attackSpeed, speed);
});

void test('Held Breath leaves the attack speed of every other weapon alone and still gives them its stride', (): void => {
  for (const base of [starter('heavy'), starter('crossbow'), starter('staff'), null]) {
    const world: World = wielding(base);
    const { attackSpeed, moveSpeed } = world.player.stats;
    breathe(world);
    assert.equal(world.player.stats.attackSpeed, attackSpeed, String(base));
    assert.ok(world.player.stats.moveSpeed > moveSpeed, String(base));
  }
});

void test('the haste follows the blade: it leaves with a weapon change and returns with the blade', (): void => {
  const world: World = wielding(starter('heavy'));
  const slow: number = world.player.stats.attackSpeed;
  breathe(world);
  assert.equal(world.player.stats.attackSpeed, slow);
  world.player.equipped.weapon = weapon(starter('blade'));
  refreshPlayer(world);
  const fast: number = world.player.stats.attackSpeed;
  world.player.equipped.weapon = weapon(starter('heavy'));
  refreshPlayer(world);
  assert.equal(world.player.stats.attackSpeed, slow);
  world.player.powers.buffs = [];
  world.player.equipped.weapon = weapon(starter('blade'));
  refreshPlayer(world);
  near(fast - world.player.stats.attackSpeed, HASTE);
});

void test('casting Held Breath again does not stack its haste', (): void => {
  const world: World = wielding(starter('blade'));
  const speed: number = world.player.stats.attackSpeed;
  breathe(world);
  run(world, 1);
  breathe(world);
  near(world.player.stats.attackSpeed, speed + HASTE);
});

void test('the character sheet shows the haste, and a reader that names no weapon does not count it', (): void => {
  const world: World = wielding(starter('blade'));
  breathe(world);
  const { player } = world;
  near(liveCharacterSheet(world).figures.attackSpeed.total, player.stats.attackSpeed);
  assert.equal(buffMods(player.powers).some((mod): boolean => mod.stat === 'attackSpeed'), false);
});
