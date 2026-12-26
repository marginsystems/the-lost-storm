import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, shapeArena, shapeSkill } from '../test/shape-support.ts';
import { must } from '../test/support.ts';
import type { FollowUp } from './content/minion-types.ts';
import type { PowerDef, SkillDef, StatBlock } from './content/types.ts';
import type { DeepVow } from './content/vow-types.ts';
import { generateItem } from './items.ts';
import { firePowers, wornPowers } from './powers.ts';
import { createRng } from './rng.ts';
import { expectedHit, resolveSkill } from './stats.ts';
import { heldForm } from './world/character.ts';
import { chargedSkill, echoedSkill, followedSkill } from './world/skills.ts';

const world = shapeArena(['cleave']);
const powers: PowerDef[] = ['one', 'two', 'three'].map((family: string): PowerDef => ({ family, text: '', skillMods: [], variants: [], triggers: [] }));
const spent: string[] = world.content.skillTree.filter((node): boolean => node.skillMods.length === 0 && node.variants.length === 0).map((node): string => node.id);

function statsAt(damage: number): StatBlock {
  return { ...world.player.stats, damageMin: damage, damageMax: damage, damagePercent: 0, critChance: 0 };
}

void test('Whirling Cleave shares its falloff once with on-hit spells and keeps the third hit trigger', (): void => {
  for (const damage of [1000, 19000]) {
    const arena = shapeArena(['cleave']);
    const hero = arena.player;
    const stats = statsAt(damage);
    hero.stats = stats;
    hero.equipped.weapon = must(generateItem(arena.content, createRng(1), 700, 80, 'groundbreaker', null), 'hammer');
    const base = shapeSkill('cleave');
    const route = ['whirling_cleave', 'twice_swung'];
    hero.allocated = route;
    hero.level = 80;
    hero.wielding = 'heavy';
    const equipped = wornPowers(arena.content, hero.equipped);
    const raw = resolveSkill(arena.content, base, route, equipped, [], 'heavy', {}, 80);
    const whirl = heldForm(arena.content, hero, base);
    const plain = resolveSkill(arena.content, base, route, [], [], 'heavy', {}, 80, stats);
    assert.equal(plain.damage.hitTriggerScale, undefined);
    assert.equal(whirl.form, 'cleave_whirl');
    const scale: number = expectedHit(stats, whirl) / expectedHit(stats, raw);
    assert.equal(scale < 1, damage === 19000);
    const clap = shapeSkill('thunderclap');
    const manual = heldForm(arena.content, hero, clap);
    const interval: number = raw.windup + raw.recovery;
    const rate: number = expectedHit(stats, raw) * (1 + raw.echoShare) / interval + expectedHit(stats, manual) / Math.max(0.6, 3 * interval / 2);
    const threshold: number = 9600 * (80 / 36) ** 2.4;
    assert.ok(Math.abs(rate * scale - (rate - 0.88 * Math.max(0, rate - threshold))) < 1e-7, JSON.stringify({ rate, scale, threshold, interval }));
    const target = dummy(arena, offset(1, 0));
    for (const skill of [whirl, whirl, echoedSkill(whirl)]) firePowers(arena, hero, { on: 'hit', skill, target, at: target.pos });
    assert.equal(arena.echoes.length, 1);
    const cast = must(arena.echoes[0], 'third hit').skill;
    assert.equal(cast.form, manual.form);
    assert.equal(cast.knockback, manual.knockback);
    assert.ok(Math.abs(expectedHit(stats, cast) - expectedHit(stats, manual) * scale) < 1e-7);
    assert.deepEqual(heldForm(arena.content, hero, clap), manual);
  }
});

void test('a plain swing stays on its own curve and a sworn Forkline counts toward the combined rate', (): void => {
  const arena = shapeArena(['cleave']);
  const hero = arena.player;
  hero.allocated = ['whirling_cleave', 'twice_swung'];
  hero.level = 80;
  hero.wielding = 'heavy';
  hero.stats = statsAt(22000);
  const base = shapeSkill('cleave');
  const plain = heldForm(arena.content, hero, base);
  assert.equal(plain.damage.hitTriggerScale, undefined);
  const vows = must(arena.content.runTable.vows, 'vows').flatMap((tier): readonly DeepVow[] => tier.choices);
  hero.powers.sworn = [must(vows.find((vow): boolean => vow.id === 'vow_forked_light'), 'Forked Light')];
  const sworn = heldForm(arena.content, hero, base);
  const scale: number = expectedHit(hero.stats, sworn) / expectedHit(hero.stats, plain);
  assert.ok(scale < 1);
  const target = dummy(arena, offset(1, 0));
  for (let i: number = 0; i < 6; i += 1) firePowers(arena, hero, { on: 'hit', skill: sworn, target, at: target.pos });
  assert.equal(arena.echoes.length, 1);
  const manual = heldForm(arena.content, hero, shapeSkill('forkline'));
  const cast = must(arena.echoes[0], 'sixth hit').skill;
  assert.ok(Math.abs(expectedHit(hero.stats, cast) - expectedHit(hero.stats, manual) * scale) < 1e-7);
});

void test('Ghost Wave falloff accounts for all five following waves once and preserves ordinary casts', (): void => {
  const wave = shapeSkill('ghost_wave');
  const basic = statsAt(50);
  const hit = resolveSkill(world.content, wave, [], [], [], 'crossbow', {}, 20);
  assert.deepEqual(resolveSkill(world.content, wave, [], [], [], 'crossbow', {}, 20, basic), hit);
  const strong = statsAt(2000);
  const reduced = resolveSkill(world.content, wave, [], [], [], 'crossbow', {}, 20, strong);
  const rate = (skill: SkillDef): number => {
    const amounts = skill.followUps.map((follow: FollowUp): number => expectedHit(strong, followedSkill(skill, follow.share)));
    assert.equal(amounts.length, 5);
    return (expectedHit(strong, skill) + amounts.reduce((a: number, b: number): number => a + b, 0)) / skill.cooldown;
  };
  assert.ok(rate(hit) > 1000);
  assert.ok(Math.abs(rate(reduced) - (1000 + 0.15 * (rate(hit) - 1000))) < 1e-7);
});

void test('Heavy Quarrel supports invested low damage hits and preserves full charge, echoes and high rolls', (): void => {
  const base = shapeSkill('quarrel_heave');
  const scaled = (stats: StatBlock, level: number, echo: boolean): SkillDef =>
    resolveSkill(world.content, base, echo ? [...spent, 'twice_swung'] : spent, powers, [], 'crossbow', {}, level, stats);
  for (const echo of [false, true]) {
    const low = statsAt(100);
    const attack = scaled(low, 50, echo);
    const repeats: number = echo ? 1.5 : 1;
    const raw: number = expectedHit(low, scaled(low, 30, echo)) * repeats;
    const supported: number = raw + (16000 * attack.cooldown - raw) * 0.85;
    assert.ok(Math.abs(expectedHit(low, chargedSkill(attack, 1)) * repeats - supported * 2.4) < 1e-7);
    assert.equal(scaled(statsAt(30000), 50, echo).damage.flatMin, 0);
  }
});
