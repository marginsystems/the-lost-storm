import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import { deals } from '../../sim/item-verdict.ts';
import type { AttackChoice } from './gear-focus.ts';
import { attackChoices, nextAttack } from './gear-focus.ts';

const content: Content = loadContent();
const skills: readonly SkillDef[] = Array.from(content.skills.values());
const attacks: readonly SkillDef[] = skills.filter((skill: SkillDef): boolean => deals(skill));
const first: SkillDef = must(attacks[0], 'an attack');
const second: SkillDef = must(attacks[1], 'a second attack');
const quiet: SkillDef = must(skills.find((skill: SkillDef): boolean => !deals(skill)), 'a skill that deals no damage');

void test('with one attack there is nothing to choose, so the bag asks nothing', (): void => {
  assert.deepEqual(attackChoices([first, null, quiet]), []);
  assert.deepEqual(attackChoices([]), []);
});

void test('with two attacks the bag steps through them and back to the best one', (): void => {
  const held: readonly AttackChoice[] = attackChoices([first, null, quiet, second]);
  assert.deepEqual(held, [
    { slot: 0, name: first.name },
    { slot: 3, name: second.name },
  ]);
  assert.equal(nextAttack(held, null), 0);
  assert.equal(nextAttack(held, 0), 3);
  assert.equal(nextAttack(held, 3), null);
});

void test('the words of a stepper lie in one place, so its width holds while they fade', (): void => {
  const css: string = readFileSync(new URL('./gear-focus.css', import.meta.url), 'utf8');
  assert.match(css, /\.gear-word \{\s*grid-area: 1 \/ 1;[^}]*opacity: 0;[^}]*transition:\s*opacity var\(--spring-snappy-ms\)/);
  assert.match(css, /\.gear-word\.on \{\s*opacity: 1;/);
});
