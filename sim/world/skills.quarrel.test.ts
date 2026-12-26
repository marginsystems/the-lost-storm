import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damageTo, dummy, offset, run, SHAPE_CONTENT, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef, SkillMod } from '../content/types.ts';
import { resolveSkill } from '../stats.ts';
import { chargedSkill } from './skills.ts';

function afterRoll(nodes: readonly string[]): SkillDef {
  const gloves = must(SHAPE_CONTENT.itemBases.get('nightjar_gloves')?.power, 'Nightjar');
  const skillMods = gloves.triggers.flatMap((trigger): readonly SkillMod[] => trigger.effect.type === 'empower' ? trigger.effect.skillMods : []);
  return resolveSkill(SHAPE_CONTENT, shapeSkill('cleave'), nodes, [{ ...gloves, skillMods }], [{ skill: 'cleave', becomes: 'quarrel' }]);
}

function hits(skill: SkillDef): number[] {
  const world = shapeArena([]);
  world.player.stats = { ...world.player.stats, damageMin: 400, damageMax: 400, damagePercent: 0 };
  world.player.skills[0] = skill;
  const target = dummy(world, offset(1.4, 0));
  const events = run(world, 0.7, [{ type: 'skill', slot: 0, aim: target.pos, targetId: target.id }]);
  return damageTo(events, target.id).toSorted((a: number, b: number): number => b - a);
}

void test('Nightjar adds two lighter independent Quarrels while the primary keeps its damage', (): void => {
  assert.deepEqual(hits(shapeSkill('quarrel')), [540]);
  assert.deepEqual(hits(afterRoll([])), [540, 81, 81]);
  assert.deepEqual(hits(afterRoll(['hailfall_scatter', 'hailfall_barrage'])), [594, 89, 89]);
});

void test('a charged Heavy Quarrel scales both side bolts and a Fanned Quarrel still hits once', (): void => {
  const heavy: SkillDef = chargedSkill(afterRoll(['heavy_shot']), 1);
  assert.equal(heavy.form, 'quarrel_heave');
  assert.deepEqual(hits({ ...heavy, press: null }), [1056, 158, 158]);
  const fan: SkillDef = afterRoll(['whirling_cleave']);
  assert.equal(fan.form, 'quarrel_fan');
  assert.deepEqual(hits(fan), [520]);
});

void test('an even number of independent bolts retains one full primary with or without a shared fan', (): void => {
  const skill: SkillDef = afterRoll([]);
  assert.ok(skill.delivery.type === 'projectile');
  for (const fan of [0, 1, 2]) {
    assert.deepEqual(hits({ ...skill, delivery: { ...skill.delivery, count: 2, fan } }), [540, 81]);
  }
});
