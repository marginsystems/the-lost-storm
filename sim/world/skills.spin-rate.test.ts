import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceAt } from '../../test/facing-support.ts';
import { dummy, offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../content/types.ts';
import { generateItem } from '../items.ts';
import { firePowers } from '../powers.ts';
import { createRng } from '../rng.ts';
import { channelCast, expectedHit } from '../stats.ts';
import { chargedSkill, startSkill, stepAction } from './skills.ts';
import { stepWorld } from './step.ts';

void test('a spin spreads the damage of a triggered spell across its own cooldown without changing its utility', (): void => {
  const world = shapeArena(['cleave_millwheel']);
  const stats = { ...world.player.stats, attackSpeed: 1.6 };
  const wheel = shapeSkill('cleave_millwheel');
  const clap = shapeSkill('thunderclap');
  const fork = shapeSkill('forkline');
  const triggered = channelCast(clap, wheel, stats, 3, 0);
  assert.equal(triggered.knockback, clap.knockback);
  assert.equal(triggered.burn, clap.burn);
  assert.ok(Math.abs(expectedHit(stats, triggered) - expectedHit(stats, clap) * 0.6 / clap.cooldown) < 1e-7);
  const forked = channelCast(fork, wheel, stats, 1, 0.6);
  assert.ok(Math.abs(expectedHit(stats, forked) - expectedHit(stats, fork) * 0.6 / fork.cooldown) < 1e-7);
  assert.equal(channelCast(clap, wheel, stats, 3, 5), clap);
  assert.equal(channelCast(clap, shapeSkill('cleave'), stats, 3, 0), clap);
  const free: SkillDef = { ...clap, cooldown: 0 };
  assert.equal(channelCast(free, wheel, stats, 3, 0), free);
});

void test('every third Millwheel pulse still casts Thunderclap and neither the item nor manual attacks change', (): void => {
  const world = shapeArena(['cleave_millwheel']);
  const player = world.player;
  player.equipped.legs = must(generateItem(world.content, createRng(1), 100, 20, 'gyre_stitched_breeches', null), 'Gyre');
  player.stats = { ...player.stats, attackSpeed: 1 };
  const wheel = { ...shapeSkill('cleave_millwheel'), id: 'cleave' };
  const clap = shapeSkill('thunderclap');
  const mana: number = player.mana;
  for (let i: number = 1; i <= 6; i += 1) {
    firePowers(world, player, { on: 'pulse', skill: wheel, target: null, at: player.pos });
    assert.equal(world.echoes.length, Math.floor(i / 3));
  }
  for (const echo of world.echoes) {
    assert.equal(echo.skill.id, 'thunderclap');
    assert.equal(echo.fromPulse, true);
    assert.ok(Math.abs(echo.skill.damage.weaponPercent - 1.5 * 0.96 / 4) < 1e-7);
  }
  assert.equal(clap.damage.weaponPercent, 1.5);
  assert.equal(player.mana, mana);
});

void test('held turns use refreshed damage after a buff and preserve the casting form', (): void => {
  const world = shapeArena(['cleave_millwheel']);
  const player = world.player;
  const wheel = shapeSkill('cleave_millwheel');
  player.stats = { ...player.stats, attackSpeed: 1 };
  player.held.push(0);
  faceAt(player, offset(1, 0));
  startSkill(world, player, wheel, { x: 1, z: 0 }, 0);
  stepAction(world, player, wheel.windup);
  const action = must(player.action, 'spin');
  assert.equal(action.phase, 'channel');
  const refreshed = { ...wheel, damage: { ...wheel.damage, flatMin: 17, flatMax: 17 } };
  player.skills[0] = refreshed;
  dummy(world, offset(1, 0));
  world.events = [];
  stepAction(world, player, action.timeLeft);
  const pulse = must(world.events.find((event): boolean => event.type === 'skill_impact'), 'pulse');
  assert.ok(pulse.type === 'skill_impact');
  assert.equal(pulse.skill.damage.flatMin, 17);
  assert.equal(pulse.skill.form, wheel.form);
  assert.equal(action.skill.damage.flatMin, 0);
});

void test('full Heavy Quarrel charges keep their hit and pierce with a wider path at both simulation rates', (): void => {
  const base = shapeSkill('quarrel_heave');
  const full = chargedSkill(base, 1);
  assert.ok(base.press?.type === 'charge' && full.delivery.type === 'projectile');
  assert.ok(Math.abs(full.damage.weaponPercent - 2.64) < 1e-7);
  assert.equal(full.delivery.radius, 0.8);
  assert.equal(full.delivery.pierce, 3);
  assert.ok(base.press.max <= (base.press.damageScale - 1) * base.recovery);
  for (const hz of [30, 60]) {
    const world = shapeArena(['quarrel_heave']);
    const aim = offset(6, 0);
    faceAt(world.player, aim);
    const starts: number[] = [];
    const shots: number[] = [];
    for (let tick: number = 0; tick < 2 * hz; tick += 1) {
      const idle: boolean = world.player.action === null && (world.player.cooldowns[base.id] ?? 0) <= 0;
      const events = stepWorld(world, idle ? [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim, targetId: null }] : [], 1 / hz);
      for (const event of events) {
        if (event.type === 'skill_start') starts.push(tick);
        if (event.type === 'projectile_spawn') shots.push(tick);
      }
    }
    assert.equal(shots.length, 2);
    assert.ok(Math.abs((must(shots[0], 'shot') - must(starts[0], 'start')) / hz - base.press.max) <= 1 / hz);
    assert.ok((must(shots[1], 'second shot') - must(shots[0], 'first shot')) / hz <= 0.9);
  }
});
