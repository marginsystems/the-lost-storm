import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, SkillDef } from './content/types.ts';
import { attackLine, deals } from './item-verdict.ts';

const content: Content = loadContent();
const attacks: readonly SkillDef[] = Array.from(content.skills.values()).filter((skill: SkillDef): boolean => deals(skill));
const first: SkillDef = must(attacks[0], 'an attack');
const other: SkillDef = must(attacks.find((skill: SkillDef): boolean => skill.form !== first.form), 'an attack of another form');

void test('the attack is named only when it explains a change in damage', (): void => {
  assert.equal(attackLine(first, first, 0), null);
  assert.equal(attackLine(first, first, 0.004), null);
  assert.equal(attackLine(first, first, 0.12), `With ${first.name}`);
  assert.equal(attackLine(first, first, -0.12), `With ${first.name}`);
});

void test('an attack that turns into another is always named', (): void => {
  assert.equal(attackLine(first, other, 0), `${first.name} → ${other.name}`);
  assert.equal(attackLine(first, null, 0.2), null);
  assert.equal(attackLine(null, first, 0.2), `With ${first.name}`);
});
