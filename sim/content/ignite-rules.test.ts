import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import { igniteProblems } from './ignite-rules.ts';
import { shapeDelivery } from './parse-shapes.ts';
import type { ShapeDelivery } from './parse-shapes.ts';
import { ContentError } from './read.ts';
import type { Content, SkillDef } from './types.ts';

const ROUND: Readonly<Record<string, unknown>> = { range: 0, radius: 4, duration: 6, pulse: 1, pull: 0, slow: 1, anchor: 'caster' };

function lit(ignites: readonly Readonly<Record<string, unknown>>[], shape: Readonly<Record<string, unknown>> = ROUND): ShapeDelivery {
  return shapeDelivery('area', { ...shape, ignites }, 'x');
}

void test('an area reads which weapon sets alight, with which skills and for what share of the blow', (): void => {
  const read: ShapeDelivery = lit([{ group: 'main', share: 0.25, weapon: 'blade' }]);
  assert.equal(read.type, 'area');
  assert.deepEqual(read.ignites, [{ weapon: 'blade', target: { type: 'group', group: 'main' }, share: 0.25 }]);
  assert.equal(read.aura, null);
});

void test('an area that sets alight needs a weapon, a skill, a share and a round shape', (): void => {
  assert.throws((): unknown => lit([{ group: 'main', share: 0.25 }]), ContentError);
  assert.throws((): unknown => lit([{ share: 0.25, weapon: 'blade' }]), ContentError);
  assert.throws((): unknown => lit([{ group: 'main', weapon: 'blade' }]), ContentError);
  assert.throws((): unknown => lit([]), ContentError);
  assert.throws((): unknown => lit([{ group: 'main', share: 0.25, weapon: 'blade' }], { ...ROUND, anchor: 'ground', length: 6 }), ContentError);
});

void test('an area that names an unknown weapon or skill group, or has no burn to give, is reported', (): void => {
  const content: Content = loadContent();
  const fire: SkillDef = must(content.skills.get('banked_fire'), 'banked_fire');
  const broken: SkillDef = { ...fire, id: 'broken_fire', burn: null, delivery: lit([{ group: 'no_such_group', share: 0.25, weapon: 'spoon' }]) };
  const skills: Map<string, SkillDef> = new Map<string, SkillDef>([...content.skills, ['broken_fire', broken]]);
  assert.deepEqual(igniteProblems(content), []);
  assert.deepEqual(igniteProblems({ ...content, skills }), [
    "skill broken_fire's area sets alight without a burn of its own",
    "skill broken_fire's area names unknown skill group no_such_group",
    "skill broken_fire's area names unknown weapon group spoon",
  ]);
});
