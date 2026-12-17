import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceAt } from '../../test/facing-support.ts';
import { cast, offset, run, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, SkillDef } from '../content/types.ts';
import { distance } from '../math.ts';
import { resolveSkill } from '../stats.ts';
import { placeArea } from './areas.ts';
import { offenceOf } from './combat.ts';
import { stepWorld } from './step.ts';
import type { AreaState, World, WorldEvent } from './types.ts';

const content: Content = loadContent();

function walls(world: World): AreaState[] {
  return world.areas.filter((area: AreaState): boolean => area.skill.id === 'firewall_segment' && area.ownerId === world.player.id && area.timeLeft > 0);
}

void test('Ember Swift lays connected blocking Firewall segments in its wake that Flashover can flare', (): void => {
  const world: World = shapeArena(['ember_swift', 'flashover']);
  const start = { ...world.player.pos };
  const aim = offset(20, 0);
  stepWorld(world, [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim, targetId: null }], SHAPE_DT);
  const flying: WorldEvent[] = run(world, 0.45);
  assert.ok(flying.every((event: WorldEvent): boolean => event.type !== 'channel_end'));
  const laid: AreaState[] = walls(world);
  assert.ok(laid.length >= 2, `expected at least 2 wall segments in wake, got ${laid.length}`);
  assert.ok(distance(must(laid[0], 'first').pos, start) < 1e-6);
  for (let index: number = 1; index < laid.length; index += 1) {
    const prev: AreaState = must(laid[index - 1], 'prev');
    const next: AreaState = must(laid[index], 'next');
    const end = { x: prev.pos.x + prev.toward.x * prev.reach, z: prev.pos.z + prev.toward.z * prev.reach };
    assert.ok(distance(end, next.pos) < 1e-6);
    assert.ok(next.toward.x > 0.99);
  }
  const landed: WorldEvent[] = stepWorld(world, [{ type: 'hold', slot: 0, down: false }], SHAPE_DT);
  assert.ok(landed.every((event: WorldEvent): boolean => event.type !== 'channel_end'));
  faceAt(world.player, aim);
  const flared: WorldEvent[] = [...cast(world, 1, aim), ...run(world, 0.5)];
  assert.ok(flared.some((event: WorldEvent): boolean => event.type === 'skill_impact' && event.skill.id === 'flashover_burst'));
});

void test('Ember Swift still takes off when 20 wall segments are already standing and burns out the oldest', (): void => {
  const world: World = shapeArena(['ember_swift']);
  const start = { ...world.player.pos };
  const piece: SkillDef = must(content.skills.get('firewall_segment'), 'firewall_segment');
  for (let index: number = 0; index < 20; index += 1) placeArea(world, offenceOf(world.player), piece, { x: start.x + 2 + index * 0.4, z: start.z - 4 }, { x: 0, z: 1 });
  assert.equal(walls(world).length, 20);
  world.player.mana = world.player.stats.maxMana;
  const aim = offset(30, 0);
  stepWorld(world, [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim, targetId: null }], SHAPE_DT);
  assert.equal(world.player.action?.skill.id, 'ember_swift');
  run(world, 0.45);
  assert.equal(walls(world).length, 20);
  assert.ok(walls(world).some((area: AreaState): boolean => distance(area.pos, start) < 1e-6));
});

void test('Long Flash scales Flicker reach and cooldown and Ember Swift flight duration and cooldown', (): void => {
  const roll: SkillDef = must(content.skills.get('dodge_roll'), 'dodge_roll');
  const swift: SkillDef = must(content.skills.get('ember_swift'), 'ember_swift');
  const baseNodes: readonly string[] = ['stone_thunderclap', 'stone_bellows', 'stone_flicker'];
  const baseFlicker: SkillDef = resolveSkill(content, roll, baseNodes, [], [], 'heavy', {}, 1);
  const highFlicker: SkillDef = resolveSkill(content, roll, baseNodes, [], [], 'heavy', {}, 30);
  const upgradedFlicker: SkillDef = resolveSkill(content, roll, [...baseNodes, 'stone_long_flicker'], [], [], 'heavy', {}, 1);
  assert.equal(baseFlicker.form, 'dodge_roll_flicker');
  assert.ok(highFlicker.cooldown < baseFlicker.cooldown);
  assert.ok(upgradedFlicker.cooldown < baseFlicker.cooldown);
  assert.ok(baseFlicker.delivery.type === 'blink' && upgradedFlicker.delivery.type === 'blink');
  assert.ok(upgradedFlicker.delivery.range > baseFlicker.delivery.range * 1.3);

  const baseSwift: SkillDef = resolveSkill(content, swift, baseNodes, [], [], 'heavy', {}, 1);
  const upgradedSwift: SkillDef = resolveSkill(content, swift, [...baseNodes, 'stone_long_flicker'], [], [], 'heavy', {}, 1);
  assert.ok(baseSwift.press?.type === 'travel' && upgradedSwift.press?.type === 'travel');
  assert.ok(upgradedSwift.press.max > baseSwift.press.max * 1.3);
  assert.ok(upgradedSwift.cooldown < baseSwift.cooldown);
});

void test('Rising Flock and Cinder Flock expand Flashover from 3 to 5 to 7 piercing birds', (): void => {
  const banked: SkillDef = must(content.skills.get('banked_fire'), 'banked_fire');
  const base: SkillDef = resolveSkill(content, banked, ['stone_banked_fire', 'stone_flashover'], [], [], 'heavy', {}, 1);
  const mid: SkillDef = resolveSkill(content, banked, ['stone_banked_fire', 'stone_flashover', 'stone_rising_flock'], [], [], 'heavy', {}, 1);
  const late: SkillDef = resolveSkill(content, banked, ['stone_banked_fire', 'stone_flashover', 'stone_rising_flock', 'kiln_cinder_flock'], [], [], 'heavy', {}, 1);
  assert.ok(base.delivery.type === 'projectile' && mid.delivery.type === 'projectile' && late.delivery.type === 'projectile');
  assert.equal(base.delivery.count, 3);
  assert.equal(mid.delivery.count, 5);
  assert.equal(mid.delivery.pierce, base.delivery.pierce + 1);
  assert.equal(late.delivery.count, 7);
  assert.ok(late.delivery.range > base.delivery.range * 1.2);
  assert.ok(late.damage.weaponPercent > mid.damage.weaponPercent);
});

void test('Ember Swift flying into an arena edge clips cleanly without gaps or stalling', (): void => {
  const world: World = shapeArena(['ember_swift']);
  const aim = offset(40, 0);
  stepWorld(world, [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim, targetId: null }], SHAPE_DT);
  run(world, 1.4);
  const laid: AreaState[] = walls(world);
  assert.ok(laid.length >= 2);
  for (let index: number = 1; index < laid.length; index += 1) {
    const prev: AreaState = must(laid[index - 1], 'prev');
    const next: AreaState = must(laid[index], 'next');
    const end = { x: prev.pos.x + prev.toward.x * prev.reach, z: prev.pos.z + prev.toward.z * prev.reach };
    assert.ok(distance(end, next.pos) < 1e-4);
  }
});
