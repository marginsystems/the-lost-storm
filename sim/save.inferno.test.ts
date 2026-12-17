import assert from 'node:assert/strict';
import { test } from 'node:test';
import { made, played, roundTrip, saveContent } from '../test/save-support.ts';
import { must } from '../test/support.ts';
import type { WeaponGroup } from './content/chart-types.ts';
import type { SkillDef } from './content/types.ts';
import { createWorld } from './world/create.ts';
import type { World } from './world/types.ts';

const FIREWALKER: readonly string[] = ['stone_thunderclap', 'tempered_body', 'stone_1', 'bedrock', 'stone_held_breath', 'stone_4', 'gathered_clap', 'stone_7', 'stone_bellows', 'mountain_falls', 'stone_banked_fire', 'stone_flashover', 'stone_5', 'stone_6', 'heaving_cleave', 'stone_fire_burst'];

function oldFirewalker(): World {
  const old: World = played();
  old.player.level = 22;
  old.player.allocated = [...FIREWALKER];
  old.player.learned.push('dodge_roll', 'firewall');
  old.player.bar = ['firewall', 'thunderclap', null, 'banked_fire', null, 'dodge_roll'];
  old.player.equipped.weapon = made(must(saveContent.chart.weaponGroups.find((group: WeaponGroup): boolean => group.id === 'heavy'), 'heavy weapons').starter, 'common', 18);
  return old;
}

void test('a save from before Inferno loads with Inferno wherever Firewall was on the bar and in what was learned', (): void => {
  const world: World = createWorld(saveContent, { seed: 3, save: roundTrip(oldFirewalker()) });
  assert.equal(world.player.bar[0], 'inferno');
  assert.equal(must(world.player.skills[0], 'slot one').id, 'inferno');
  assert.ok(!world.player.bar.includes('firewall'));
  assert.ok(!world.player.learned.includes('firewall'));
  assert.ok(world.player.learned.includes('inferno'));
  assert.deepEqual(world.player.allocated, FIREWALKER);
});

void test('the node that taught Firewall teaches Inferno and keeps the longer Dodge Roll', (): void => {
  const world: World = createWorld(saveContent, { seed: 3, save: roundTrip(oldFirewalker()) });
  const roll: SkillDef = must(world.player.skills[5], 'dodge');
  const base: SkillDef = must(saveContent.skills.get('dodge_roll'), 'base dodge');
  assert.ok(roll.delivery.type === 'dash' && base.delivery.type === 'dash');
  assert.ok(Math.abs(roll.delivery.distance - base.delivery.distance * 1.3) < 1e-9);
  const again: World = createWorld(saveContent, { seed: 4, save: roundTrip(world) });
  assert.deepEqual(again.player.bar, world.player.bar);
});
