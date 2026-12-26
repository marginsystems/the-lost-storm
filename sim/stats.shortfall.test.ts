import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damageTo, dummy, offset, run, shapeArena, shapeSkill } from '../test/shape-support.ts';
import type { PowerDef, SkillDef, StatBlock } from './content/types.ts';
import { expectedHit, resolveSkill } from './stats.ts';

const world = shapeArena(['cleave']);

function offence(weapon: number): StatBlock {
  return { ...world.player.stats, damageMin: weapon, damageMax: weapon, damagePercent: 0, critChance: 0 };
}

function strike(stats: StatBlock, echo: boolean): SkillDef {
  return resolveSkill(world.content, shapeSkill('cleave'), echo ? ['twice_swung'] : [], [], [{ skill: 'cleave', becomes: 'spell_strike' }], 'staff', {}, 20, stats);
}

void test('Echoes adds damage to a staff cast without duplicating the full shortfall allowance', (): void => {
  const arena = shapeArena(['cleave']);
  const stats = offence(100);
  const plain: number = expectedHit(stats, strike(stats, false));
  const echoed = strike(stats, true);
  assert.equal(echoed.echoShare, 0.5);
  arena.player.stats = stats;
  arena.player.skills[0] = echoed;
  const target = dummy(arena, offset(2, 0));
  const hits = damageTo(run(arena, 1, [{ type: 'skill', slot: 0, aim: target.pos, targetId: target.id }]), target.id);
  assert.equal(hits.length, 2);
  const total: number = hits.reduce((sum: number, hit: number): number => sum + hit, 0);
  assert.ok(total > plain && total < plain * 1.1);
  const better = offence(200);
  assert.ok(expectedHit(better, strike(better, true)) > expectedHit(stats, echoed));
  const strong = offence(900);
  assert.equal(expectedHit(strong, strike(strong, true)), expectedHit(strong, strike(strong, false)));
});

void test('Firewheel lifts weak turns while retaining equipment and held Echoes gains', (): void => {
  const wheel = (level: number, weapon: number, echo: boolean): SkillDef => resolveSkill(world.content, shapeSkill('cleave'), ['heaving_cleave', 'kindled_turn', ...(echo ? ['twice_swung'] : [])], [], [], 'heavy', {}, level, offence(weapon));
  const weak = wheel(20, 100, false);
  assert.equal(weak.form, 'cleave_firewheel');
  assert.ok(weak.momentum !== null);
  const base: number = weak.damage.weaponPercent * 100;
  assert.ok(Math.abs(expectedHit(offence(100), weak) - (base + (550 - base) * 0.8)) < 0.001);
  assert.equal(wheel(10, 100, false).damage.flatMin, 0);
  assert.equal(wheel(50, 1000, false).damage.flatMin, 0);
  assert.ok(expectedHit(offence(200), wheel(20, 200, false)) > expectedHit(offence(100), weak));
  const echoed = wheel(20, 100, true);
  assert.equal(echoed.echo, 0);
  assert.ok(expectedHit(offence(100), echoed) > expectedHit(offence(100), weak));
});

const powers: PowerDef[] = ['one', 'two', 'three'].map((family: string): PowerDef => ({ family, text: '', skillMods: [], variants: [], triggers: [] }));
const spent: readonly string[] = world.content.skillTree.filter((node): boolean => node.skillMods.length === 0 && node.variants.length === 0).slice(0, 15 * world.content.chart.pointsPerLevel).map((node): string => node.id);

void test('low damage main attacks keep upgrade gains and leave strong hits unchanged', (): void => {
  for (const [form, level, target] of [['cleave_millwheel', 20, 345], ['quarrel', 20, 1100], ['cleave_whirl', 20, 570]] as const) {
    const attack = (weapon: number, at: number, active: readonly PowerDef[] = powers, route: readonly string[] = spent): SkillDef => resolveSkill(world.content, shapeSkill(form), route, active, [], null, {}, at, offence(weapon));
    const weak = attack(100, level);
    const base: number = weak.damage.weaponPercent * 100;
    assert.ok(Math.abs(expectedHit(offence(100), weak) - (base + (target - base) * 0.9)) < 0.001);
    assert.equal(attack(100, 10).damage.flatMin, 0);
    assert.equal(attack(100, level, []).damage.flatMin, 0);
    assert.equal(attack(100, level, powers, []).damage.flatMin, 0);
    const half: number = (form === 'cleave_millwheel' ? 15 : 10) * world.content.chart.pointsPerLevel / 2;
    assert.ok(Math.abs(attack(100, level, powers, spent.slice(0, half)).damage.flatMin * 2 - weak.damage.flatMin) < 0.001);
    const temporary: PowerDef = { family: '', text: '', skillMods: [], variants: [], triggers: [] };
    assert.equal(attack(100, level, [temporary]).damage.flatMin, 0);
    assert.ok(Math.abs(attack(100, level, powers.slice(0, 1)).damage.flatMin * 3 - weak.damage.flatMin) < 0.001);
    assert.equal(attack(10000, level).damage.flatMin, 0);
    assert.ok(expectedHit(offence(120), attack(120, level)) > expectedHit(offence(100), weak));
  }
});

void test('channel help accounts for turn speed and expected critical damage while preserving gains from both', (): void => {
  const base = offence(900);
  const cast = (speed: number, crit: number): number => {
    const stats = { ...base, attackSpeed: speed, critChance: 0.5, critMultiplier: crit };
    const skill = resolveSkill(world.content, shapeSkill('cleave_millwheel'), spent, powers, [], null, {}, 50, stats);
    assert.ok(skill.press?.type === 'channel');
    const target: number = Math.max(2200, 16200 * skill.press.interval / (speed * (1 + (crit - 1) / 2)));
    const weapon: number = base.damageMin * shapeSkill('cleave_millwheel').damage.weaponPercent;
    const allowance: number = (target - weapon) * 0.9;
    const perSecond: number = (weapon + allowance) * speed * (1 + (crit - 1) / 2) / skill.press.interval;
    const threshold: number = 9800 * (50 / 36) ** 2;
    const scale: number = perSecond > threshold ? (threshold + (perSecond - threshold) * 0.15) / perSecond : 1;
    assert.ok(Math.abs(skill.damage.flatMin - allowance * scale) < 0.001);
    assert.ok(Math.abs(base.damageMin * skill.damage.weaponPercent - weapon * scale) < 0.001);
    return expectedHit(stats, skill) * speed / skill.press.interval;
  };
  assert.ok(cast(1.1, 2) > cast(1, 2));
  assert.ok(cast(1, 2.1) > cast(1, 2));
  assert.ok(cast(1.86, 3.91) > cast(1, 2));
});
