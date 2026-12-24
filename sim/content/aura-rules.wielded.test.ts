import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { auraProblems } from './aura-rules.ts';
import { loadContent } from './content.ts';
import { shapeDelivery } from './parse-shapes.ts';
import type { ShapeDelivery } from './parse-shapes.ts';
import { ContentError } from './read.ts';
import type { Content, SkillDef } from './types.ts';

const STANDING: Readonly<Record<string, unknown>> = { range: 0, radius: 9, duration: 20, pulse: 0, pull: 0, slow: 0.7, anchor: 'caster' };
const HASTE: Readonly<Record<string, unknown>> = { stat: 'attackSpeed', op: 'add', value: 0.15 };

function wielded(value: Readonly<Record<string, unknown>>): ShapeDelivery {
  return shapeDelivery('area', { ...STANDING, aura: { wielded: value } }, 'x');
}

void test('an aura reads what it changes for one weapon only', (): void => {
  const read: ShapeDelivery = wielded({ weapon: 'blade', statMods: [HASTE] });
  assert.equal(read.type, 'area');
  assert.deepEqual(read.aura?.wielded, { weapon: 'blade', statMods: [HASTE] });
  assert.throws((): unknown => wielded({ weapon: 'blade', statMods: [] }), ContentError);
  assert.throws((): unknown => wielded({ statMods: [HASTE] }), ContentError);
});

void test('an aura that favours an unknown weapon group is reported', (): void => {
  const content: Content = loadContent();
  const breath: SkillDef = must(content.skills.get('held_breath'), 'held_breath');
  const broken: SkillDef = { ...breath, id: 'broken_breath', delivery: wielded({ weapon: 'spoon', statMods: [HASTE] }) };
  const skills: Map<string, SkillDef> = new Map<string, SkillDef>([...content.skills, ['broken_breath', broken]]);
  assert.deepEqual(auraProblems({ ...content, skills }), ["skill broken_breath's aura names unknown weapon group spoon"]);
});
