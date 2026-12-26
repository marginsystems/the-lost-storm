import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapeArena, shapeSkill } from '../test/shape-support.ts';
import { must } from '../test/support.ts';
import { skillHarm } from './content/parse-combat.ts';
import type { PowerDef, SkillDef, StatBlock } from './content/types.ts';
import { damagePerSecond, expectedHit, resolveSkill } from './stats.ts';
import { stepSkill } from './world/skills.ts';

const world = shapeArena(['cleave']);
const powers: PowerDef[] = ['one', 'two', 'three'].map((family: string): PowerDef => ({ family, text: '', skillMods: [], variants: [], triggers: [] }));
const spent: readonly string[] = world.content.skillTree.filter((node): boolean => node.skillMods.length === 0 && node.variants.length === 0).map((node): string => node.id);

function offence(damage: number, speed: number = 1): StatBlock {
  return { ...world.player.stats, damageMin: damage, damageMax: damage, attackSpeed: speed, damagePercent: 0, critChance: 0, critMultiplier: 2 };
}

function close(value: number, expected: number): void {
  assert.ok(Math.abs(value - expected) < 0.00001, String(value) + ' vs ' + String(expected));
}

void test('Cleave support needs a weapon, permanent powers and investment and scales once on each combo step', (): void => {
  const stats = offence(340);
  const cleave = (route: readonly string[], active: readonly PowerDef[], held: string | null, level: number = 20): SkillDef => resolveSkill(world.content, shapeSkill('cleave'), route, active, [], held, {}, level, stats);
  const full = cleave(spent, powers, 'heavy');
  close(damagePerSecond(stats, full), 1000 + 0.85 * (3000 - 1000));
  close(cleave(spent, powers.slice(1), 'heavy').damage.flatMin, full.damage.flatMin * 2 / 3);
  close(cleave(spent.slice(0, 10), powers, 'heavy').damage.flatMin, full.damage.flatMin / 2);
  const temp: PowerDef = { ...must(powers[0], 'power'), family: '' };
  for (const other of [cleave([], powers, 'heavy'), cleave(spent, [temp], 'heavy'), cleave(spent, powers, null), cleave(spent, powers, 'heavy', 10)]) {
    assert.equal(other.damage.flatMin, 0);
  }
  for (const step of must(full.combo, 'combo').steps) close(expectedHit(stats, stepSkill(full, step)), expectedHit(stats, full) * step.damageScale);
});

function output(stats: StatBlock, echo: boolean): number {
  const skill = resolveSkill(world.content, shapeSkill('cleave'), echo ? [...spent, 'twice_swung'] : spent, powers, [], 'heavy', {}, 20, stats);
  return damagePerSecond(stats, skill) * (skill.echo > 0 ? 1 + skill.echoShare : 1);
}

void test('critical damage, a faster weapon and Echoes still improve a supported main attack', (): void => {
  const base = offence(340);
  const better = output(offence(374), false);
  assert.ok(better > output(base, false));
  close(output(offence(340, 1.1), false), output(base, false) * 1.1);
  close(output({ ...base, critChance: 0.1 }, false), better);
  close(output(base, true), 1500 + 0.85 * (3000 - 1500));
  close(output(offence(1360), false), 4000);
});

function strike(stats: StatBlock, level: number): SkillDef {
  return resolveSkill(world.content, shapeSkill('cleave'), [...spent, 'twice_swung'], powers, [{ skill: 'cleave', becomes: 'spell_strike' }], 'staff', {}, level, stats);
}

void test('a staff uses the stronger allowance once per cast, regardless of attack speed', (): void => {
  const stats = offence(20);
  const plain: number = (20 * 1.05 + 2 + 49 * 13) * 1.5 / 0.37;
  const hit = strike(stats, 50);
  assert.equal(hit.form, 'spell_strike');
  close(hit.echoShare, 0.5);
  close(damagePerSecond(stats, hit) * 1.5, plain + 0.85 * (28000 - plain));
  assert.deepEqual(hit.damage, strike(offence(20, 2), 50).damage);
  close(expectedHit(stats, strike(stats, 20)), 270 + 0.9 * (1130 / 1.5 - 270));
  assert.equal(strike(offence(20000), 50).damage.flatMin, 1 + 49 * 13);
});

void test('Heaving Cleave uses its own cooldown and keeps the charge benefit', (): void => {
  const stats = offence(200, 2);
  const skill = resolveSkill(world.content, shapeSkill('cleave'), [...spent, 'heaving_cleave'], powers, [], 'heavy', {}, 20, stats);
  assert.equal(skill.form, 'cleave_heave');
  const raw: number = 200 * skill.damage.weaponPercent / skill.cooldown;
  close(damagePerSecond(stats, skill), raw + (1800 - raw) * 0.85);
  assert.deepEqual(skill.press, shapeSkill('cleave_heave').press);
});

void test('fast attacks preserve ordinary damage and retain marginal gains across their falloff thresholds', (): void => {
  for (const [form, level, threshold, retained] of [['cleave', 36, 5500, 0.12], ['cleave_whirl', 36, 3200, 0.12], ['quarrel_fan', 20, 2500, 0.18]] as const) {
    const base = shapeSkill(form);
    function rate(raw: number, at: number): number {
      const stats = offence(raw * (base.windup + base.recovery) / base.damage.weaponPercent);
      const skill = resolveSkill(world.content, base, [], [], [], null, {}, at, stats);
      return damagePerSecond(stats, skill);
    }
    close(rate(threshold - 1, level), threshold - 1);
    close(rate(threshold, level), threshold);
    close(rate(threshold + 1, level), threshold + retained);
    close(rate(threshold * 2, level), threshold * (1 + retained));
    close(rate(threshold * 2, 80), threshold * 2);
  }
  const stats = offence(10000, 2);
  const heave = resolveSkill(world.content, shapeSkill('cleave'), ['heaving_cleave'], [], [], 'heavy', {}, 36, stats);
  assert.notEqual(heave.form, 'cleave');
  assert.equal(heave.damage.weaponPercent, resolveSkill(world.content, shapeSkill('cleave'), ['heaving_cleave'], [], [], 'heavy', {}, 36).damage.weaponPercent);
});

void test('the Whirling threshold grows through the campaign and a late Firewheel uses its actual turn interval', (): void => {
  const whirl = shapeSkill('cleave_whirl');
  const stats = offence(4000 * (whirl.windup + whirl.recovery) / whirl.damage.weaponPercent);
  for (const [level, threshold] of [[10, 1800], [20, 1800], [28, 2500], [36, 3200]] as const) {
    const skill = resolveSkill(world.content, whirl, [], [], [], 'blade', {}, level, stats);
    close(damagePerSecond(stats, skill), threshold + 0.12 * (4000 - threshold));
  }
  const weak = offence(100, 1.5);
  const fire = resolveSkill(world.content, shapeSkill('cleave_firewheel'), spent, powers, [], 'heavy', {}, 50, weak);
  assert.ok(fire.press?.type === 'channel');
  const raw: number = 100 * fire.damage.weaponPercent;
  close(expectedHit(weak, fire), raw + 0.85 * (16500 * fire.press.interval / 1.5 - raw));
});

void test('speed upgrades within the same simulation tick preserve each hit', (): void => {
  for (const [form, weapon, slow, fast] of [['quarrel_fan', 3000, 1.25, 1.28], ['cleave', 340, 1, 1.01]] as const) {
    const base = shapeSkill(form);
    const hit = (speed: number): number => {
      const stats = offence(weapon, speed);
      const skill = resolveSkill(world.content, base, spent, powers, [], 'heavy', {}, 20, stats);
      return expectedHit(stats, skill);
    };
    const frames: number = 30 * (base.windup + base.recovery);
    assert.equal(Math.ceil(frames / slow), Math.ceil(frames / fast));
    close(hit(fast), hit(slow));
  }
});

void test('attack rate rules reject a hard cap, a full replacement and fractional power counts', (): void => {
  const damage = shapeSkill('cleave').damage;
  assert.throws((): void => { skillHarm({ damage: { ...damage, dpsFalloff: { ...damage.dpsFalloff, retained: 0 } } }, 'test'); }, /retained/u);
  assert.throws((): void => { skillHarm({ damage: { ...damage, dpsFalloff: { ...damage.dpsFalloff, early: { level: 36, threshold: 1000 } } } }, 'test'); }, /early/u);
  assert.throws((): void => { skillHarm({ damage: { ...damage, dpsSupport: { ...damage.dpsSupport, share: 1 } } }, 'test'); }, /share/u);
  assert.throws((): void => { skillHarm({ damage: { ...damage, dpsSupport: { ...damage.dpsSupport, fullAtPowers: 1.5 } } }, 'test'); }, /fullAtPowers/u);
});
