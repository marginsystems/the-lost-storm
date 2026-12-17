import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, SkillTreeNodeDef } from './content/types.ts';
import { routeWorth, skillModValue } from './tree-stack.ts';

const content: Content = loadContent();

function masteryOnly(node: SkillTreeNodeDef, mastery: number): number {
  return node.mastery === null ? 0 : mastery;
}

void test('a capstone on a scored route counts only the places of its specialty that route holds', (): void => {
  assert.equal(routeWorth(content, masteryOnly, ['kiln_1', 'kiln_2', 'hearth_1', 'kiln_firebreak']), 3);
  assert.equal(routeWorth(content, masteryOnly, ['kiln_firebreak']), 1);
  assert.equal(routeWorth(content, masteryOnly, ['kiln_1', 'kiln_2']), 0);
});

void test('the search may count a capstone as if its whole specialty were held, but never more places than the points allow', (): void => {
  const capstone: SkillTreeNodeDef | undefined = content.skillTree.find((node: SkillTreeNodeDef): boolean => node.id === 'kiln_firebreak');
  assert.ok(capstone !== undefined);
  assert.ok(skillModValue(content, capstone, 'fire_burst', 'damagePercent', 10) < skillModValue(content, capstone, 'fire_burst', 'damagePercent', 40));
  assert.equal(skillModValue(content, capstone, 'fire_burst', 'damagePercent', 1000), skillModValue(content, capstone, 'fire_burst', 'damagePercent', 2000));
});
