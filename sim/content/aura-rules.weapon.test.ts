import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { auraProblems } from './aura-rules.ts';
import { loadContent } from './content.ts';
import { shapeDelivery } from './parse-shapes.ts';
import type { ShapeDelivery } from './parse-shapes.ts';
import { ContentError } from './read.ts';
import type { Content, SkillDef } from './types.ts';

const STANDING: Readonly<Record<string, unknown>> = { range: 0, radius: 7, duration: 30, pulse: 0, pull: 0, slow: 1, anchor: 'caster' };

function exposing(weapon: unknown): ShapeDelivery {
  return shapeDelivery('area', { ...STANDING, aura: { exposes: [{ group: 'weapon', value: 0.25, weapon }] } }, 'x');
}

void test('an exposure may name the weapon it counts for', (): void => {
  const read: ShapeDelivery = exposing('blade');
  assert.equal(read.type, 'area');
  assert.deepEqual(read.aura?.exposes, [{ target: { type: 'group', group: 'weapon' }, value: 0.25, weapon: 'blade' }]);
  assert.throws((): unknown => exposing(3), ContentError);
});

void test('an exposure that names an unknown weapon group is reported', (): void => {
  const content: Content = loadContent();
  const umbra: SkillDef = must(content.skills.get('umbra'), 'umbra');
  const skills: Map<string, SkillDef> = new Map<string, SkillDef>([...content.skills, ['broken_shadow', { ...umbra, id: 'broken_shadow', delivery: exposing('spoon') }]]);
  assert.deepEqual(auraProblems({ ...content, skills }), ["skill broken_shadow's aura names unknown weapon group spoon"]);
});
