import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../test/arena-support.ts';
import { must } from '../test/support.ts';
import type { Content, PowerDef, SkillDef } from './content/types.ts';
import { generateItem, slotOf } from './items.ts';
import { buffMods, firePowers, heldPowers, stepPowerState } from './powers.ts';
import { resolveSkill } from './stats.ts';
import { createRng } from './rng.ts';
import type { EchoState, ItemInstance, World } from './world/types.ts';

const content: Content = ARENA_CONTENT;
const skill = (id: string): SkillDef => must(content.skills.get(id), id);

function wear(world: World, base: string): void {
  const made: ItemInstance = must(generateItem(content, createRng(world.nextItemUid), world.nextItemUid, 20, base, null), base);
  world.nextItemUid += 1;
  world.player.equipped[must(slotOf(content, made), base)] = made;
}

function resolved(world: World, id: string): SkillDef {
  const powers: readonly PowerDef[] = heldPowers(content, world.player.equipped, world.player.powers);
  return resolveSkill(content, skill(id), [], powers, [], world.player.wielding, world.player.changes);
}

function rolled(world: World): boolean {
  return firePowers(world, world.player, { on: 'use', skill: skill('dodge_roll'), target: null, at: world.player.pos });
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

void test('the Forkstep Boots cast a Forkline where a roll lands, then wait two seconds before the next', (): void => {
  const world: World = arena(3);
  wear(world, 'forkstep_boots');
  place(world, 'test_shambler', { x: ARENA_CENTRE.x + 3, z: ARENA_CENTRE.z });
  rolled(world);
  rolled(world);
  assert.deepEqual(world.echoes.map((echo: EchoState): string => echo.skill.id), ['forkline']);
  stepPowerState(world.player.powers, 2.1);
  rolled(world);
  assert.equal(world.echoes.length, 2);
});

void test('the Grindstone Token widens every spin by 15% and heals 2 Life for each enemy it strikes', (): void => {
  const world: World = arena(4);
  const plain: SkillDef = resolved(world, 'cleave_whirl');
  wear(world, 'grindstone_token');
  const worn: SkillDef = resolved(world, 'cleave_whirl');
  assert.equal(worn.lifeOnHit, plain.lifeOnHit + 2);
  assert.ok(plain.delivery.type === 'nova' && worn.delivery.type === 'nova');
  assert.ok(near(worn.delivery.radius, plain.delivery.radius * 1.15));
  assert.deepEqual(resolved(world, 'cleave').delivery, resolveSkill(content, skill('cleave'), []).delivery);
});

void test('the Hushfoot Boots add a pierce to Quarrel and 20% move speed for two seconds after a roll', (): void => {
  const world: World = arena(5);
  const plain: SkillDef = resolved(world, 'quarrel');
  wear(world, 'hushfoot_boots');
  const worn: SkillDef = resolved(world, 'quarrel');
  assert.ok(plain.delivery.type === 'projectile' && worn.delivery.type === 'projectile');
  assert.equal(worn.delivery.pierce, plain.delivery.pierce + 1);
  assert.ok(rolled(world));
  const speed = must(buffMods(world.player.powers)[0], 'speed');
  assert.equal(speed.stat, 'moveSpeed');
  assert.ok(near(speed.value, 0.2));
  stepPowerState(world.player.powers, 2.1);
  assert.deepEqual(buffMods(world.player.powers), []);
});

void test('the Faultline Idol makes Thunderclap hit 25% harder and stagger 50% longer', (): void => {
  const world: World = arena(6);
  const plain: SkillDef = resolved(world, 'thunderclap');
  assert.ok(plain.stagger > 0);
  wear(world, 'faultline_idol');
  const worn: SkillDef = resolved(world, 'thunderclap');
  assert.ok(near(worn.stagger, plain.stagger * 1.5));
  assert.ok(near(worn.damage.weaponPercent, plain.damage.weaponPercent * 1.25));
  assert.ok(near(worn.damage.flatMax, plain.damage.flatMax * 1.25));
});
