import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, SkillTreeNodeDef } from './content/types.ts';
import { changesHeld, findNode, offersChange } from './progression.ts';

const content: Content = loadContent();

void test('indexed findNode returns the exact skill-tree node and null for unknown ids', (): void => {
  for (const node of content.skillTree) assert.equal(findNode(content, node.id), node);
  assert.equal(findNode(content, '__missing_node__'), null);
});

void test('findNode caches per skillTree array so custom trees never collide', (): void => {
  const first: SkillTreeNodeDef | undefined = content.skillTree[0];
  assert.ok(first !== undefined);
  const custom: Content = { ...content, skillTree: [{ ...first, id: 'custom_node_only' }] };
  assert.equal(findNode(custom, 'custom_node_only')?.id, 'custom_node_only');
  assert.equal(findNode(custom, first.id), null);
  assert.equal(findNode(content, 'custom_node_only'), null);
});

void test('offersChange and changesHeld match all variant nodes across allocated lists', (): void => {
  const variantNodes: SkillTreeNodeDef[] = content.skillTree.filter((node: SkillTreeNodeDef): boolean => node.variants.length > 0);
  assert.ok(variantNodes.length > 0);
  const allocated: string[] = variantNodes.map((node: SkillTreeNodeDef): string => node.id);
  for (const node of variantNodes) {
    for (const variant of node.variants) {
      assert.equal(offersChange(content, allocated, variant.skill, variant.becomes), true);
      assert.equal(offersChange(content, [], variant.skill, variant.becomes), false);
      const held = changesHeld(content, allocated, variant.skill);
      assert.ok(held.some((entry): boolean => entry.becomes === variant.becomes));
    }
  }
});
