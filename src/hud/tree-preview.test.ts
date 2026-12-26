import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef, SkillTreeNodeDef, SkillVariant } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { beginnings } from './tree-beginning.ts';
import { previewSkills } from './tree-preview.ts';

const content: Content = loadContent();

function preview(id: string, worn: readonly SkillVariant[] = [], form: string | null = null): string[] {
  const node: SkillTreeNodeDef = must(content.skillTree.find((entry: SkillTreeNodeDef): boolean => entry.id === id), id);
  return previewSkills(content, node, worn, form).map((skill: SkillDef): string => skill.id);
}

void test('every starting choice and every active skill has a preview, passive nodes have none', (): void => {
  for (const { node } of beginnings(content, null)) assert.ok(preview(node.id).length > 0, node.id);
  for (const node of content.skillTree) {
    const skills: string[] = preview(node.id);
    assert.equal(skills.length, Number(node.unlock !== null) + Number(node.variants.length > 0), node.id);
    for (const { becomes } of node.variants) assert.deepEqual(preview(node.id, [], becomes), [becomes]);
  }
});

void test('the preview follows equipped forms, the hovered alternate and both sides of a dual unlock', (): void => {
  const bow: readonly SkillVariant[] = must(content.itemBases.get('hand_crossbow'), 'bow').variants;
  assert.deepEqual(preview('whirling_cleave'), ['cleave_whirl']);
  assert.deepEqual(preview('whirling_cleave', bow), ['quarrel_fan']);
  assert.deepEqual(preview('whirling_cleave', bow, 'quarrel_heave'), ['quarrel_heave']);
  assert.deepEqual(preview('endless_turn'), ['cleave_millwheel']);
  assert.deepEqual(preview('stone_flashover'), ['flashover', 'ember_swift']);
});
