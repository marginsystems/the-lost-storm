import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damageTo, dummy, offset, run, shapeArena, shapeSkill } from '../test/shape-support.ts';
import type { SkillDef, StatBlock } from './content/types.ts';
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
