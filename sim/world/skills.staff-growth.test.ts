import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damageTo, dummy, offset, run, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef, StatBlock } from '../content/types.ts';
import { expectedHit, resolveSkillBar } from '../stats.ts';

const world = shapeArena(['spell_strike']);

function offence(weapon: number): StatBlock {
  return { ...world.player.stats, damageMin: weapon, damageMax: weapon, damagePercent: 0, critChance: 0 };
}

function strike(level: number, stats: StatBlock): SkillDef {
  return must(resolveSkillBar(world.content, ['cleave'], [], [], [{ skill: 'cleave', becomes: 'spell_strike' }], null, {}, level, stats)[0], 'staff attack');
}

void test('Spell Strike closes part of the normal hit gap while retaining gains from equipment', (): void => {
  const low = offence(100);
  const higher = offence(200);
  const strong = offence(900);
  const basic: number = 105 + 2 + 19 * 13;
  const boosted: number = expectedHit(low, strike(20, low));
  assert.ok(Math.abs(boosted - (basic + (1130 - basic) * 0.9)) < 0.001);
  assert.ok(expectedHit(higher, strike(20, higher)) > boosted);
  assert.equal(expectedHit(strong, strike(20, strong)), 945 + 2 + 19 * 13);
  assert.equal(strike(10, low).damage.flatMin, 1 + 9 * 13 / 2);
  assert.equal(strike(80, low).damage.flatMin, 1 + 79 * 13);
  assert.deepEqual(strike(20, { ...low, critChance: 0.5 }), strike(20, low));
  assert.deepEqual(strike(20, low).delivery, shapeSkill('spell_strike').delivery);
});

void test('the extra staff damage falls off with the chain and never reapplies on a jump', (): void => {
  const arena = shapeArena(['spell_strike']);
  arena.player.stats = offence(100);
  const skill = strike(20, arena.player.stats);
  arena.player.skills[0] = skill;
  const first = dummy(arena, offset(2, 0));
  const second = dummy(arena, offset(4, 0));
  const events = run(arena, 0.6, [{ type: 'skill', slot: 0, aim: first.pos, targetId: first.id }]);
  const initial = must(damageTo(events, first.id)[0], 'initial hit');
  const jump = must(damageTo(events, second.id)[0], 'jump');
  assert.ok(Math.abs(initial - expectedHit(arena.player.stats, skill)) < 2);
  assert.ok(Math.abs(jump - initial * 0.9) < 4);
});
