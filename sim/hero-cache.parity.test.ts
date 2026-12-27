import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../test/arena-support.ts';
import { must } from '../test/support.ts';
import type { ItemSlot, SkillDef, StatBlock } from './content/types.ts';
import { generateItem } from './items.ts';
import { buffMods, firePowers, heldPowers, wornVariants } from './powers.ts';
import { createRng } from './rng.ts';
import { heroStanceMods } from './stances.ts';
import { allocatedNodes, computeStats, inGroup, resolveSkill, resolveSkillBar } from './stats.ts';
import { allocateNode, chartStats, heldForm, refreshPlayer, refreshPowers } from './world/character.ts';
import { learn } from './world/learn.ts';
import type { MonsterState, World } from './world/types.ts';

const SAMPLE_NODES: readonly string[] = [
  'blade_thunderhead', 'heavy_hands', 'blade_1', 'whetstone', 'blade_4', 'whirling_cleave',
  'endless_turn', 'millstone', 'blade_millrace', 'blade_2', 'blade_3', 'maelstrom_1',
  'maelstrom_2', 'maelstrom_gyre', 'maelstrom_millrun',
];

function wear(world: World, slot: ItemSlot, base: string): void {
  world.player.equipped[slot] = must(generateItem(ARENA_CONTENT, createRng(world.nextItemUid), world.nextItemUid, 60, base, null), base);
  world.nextItemUid += 1;
}

function buildHero(): World {
  const world: World = arena(7, ARENA_CONTENT);
  world.player.level = 73;
  world.player.allocated = [...SAMPLE_NODES];
  wear(world, 'weapon', 'the_unbroken_wheel');
  wear(world, 'hands', 'grinders_bracers');
  wear(world, 'legs', 'gyre_stitched_breeches');
  wear(world, 'feet', 'millrun_boots');
  learn(world, 'cleave');
  learn(world, 'millrace');
  learn(world, 'downdraught');
  learn(world, 'squall');
  world.player.bar = [null, 'cleave', 'millrace', 'downdraught', 'squall', 'dodge_roll'];
  refreshPlayer(world);
  return world;
}

void test('cached hero stats and skills match uncached computeStats and resolveSkill bit-for-bit across buff ramps and gear edits', (): void => {
  const world: World = buildHero();
  const target: MonsterState = place(world, 'test_shambler', ARENA_CENTRE);
  const cleave: SkillDef = must(world.player.skills[1], 'cleave');
  const assertExact = (): void => {
    const { player } = world;
    const expectedStats: StatBlock = computeStats(
      ARENA_CONTENT,
      player.level,
      player.equipped,
      player.allocated,
      [...buffMods(player.powers, player.wielding), ...heroStanceMods(ARENA_CONTENT, player)],
      player.wielding,
    );
    assert.deepEqual(player.stats, expectedStats);
    assert.deepEqual(chartStats(world, player, player.allocated), expectedStats);
    const powers = heldPowers(ARENA_CONTENT, player.equipped, player.powers);
    const variants = wornVariants(ARENA_CONTENT, player.equipped);
    const expectedBar = resolveSkillBar(ARENA_CONTENT, player.bar, player.allocated, powers, variants, player.wielding, player.changes, player.level, expectedStats);
    assert.deepEqual(player.skills, expectedBar);
    const thunder: SkillDef = must(ARENA_CONTENT.skills.get('thunderclap'), 'thunderclap');
    assert.deepEqual(heldForm(ARENA_CONTENT, player, thunder), resolveSkill(ARENA_CONTENT, thunder, player.allocated, powers, variants, player.wielding, player.changes, player.level, expectedStats));
  };
  assertExact();
  for (let hit: number = 0; hit < 12; hit += 1) {
    if (firePowers(world, world.player, { on: 'hit', skill: cleave, target, at: target.pos })) refreshPowers(world, world.player);
    assertExact();
  }
  world.player.skillPoints = 5;
  allocateNode(world, 'blade_5', world.player);
  assertExact();
  wear(world, 'head', 'stormcrest_helm');
  refreshPlayer(world);
  assertExact();
});

void test('indexed allocatedNodes preserves skill-tree order and inGroup matches every chart group', (): void => {
  const reversed: readonly string[] = SAMPLE_NODES.toReversed();
  const placed = allocatedNodes(ARENA_CONTENT, [...reversed, 'blade_1'], 'two_handed');
  const expectedIds: readonly string[] = ARENA_CONTENT.skillTree.filter((node): boolean => reversed.includes(node.id)).map((node): string => node.id);
  assert.deepEqual(placed.map((node): string => node.id), expectedIds);
  for (const group of ARENA_CONTENT.chart.groups) {
    for (const skill of group.skills) assert.equal(inGroup(ARENA_CONTENT, group.id, skill), true);
  }
  assert.equal(inGroup(ARENA_CONTENT, 'main', 'nonexistent_skill'), false);
});
