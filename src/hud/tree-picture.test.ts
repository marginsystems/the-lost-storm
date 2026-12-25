import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import { CHART_OVERVIEW } from './chart-overview.ts';
import { CHART_VIEW } from './chart-view.ts';
import { nodeFace } from './tree-nodes.ts';
import { TREE_PICTURE, wantsSharp } from './tree-picture.ts';

const content: Content = loadContent();
const widest: number = Math.max(...content.skillTree.map((node: SkillTreeNodeDef): number => nodeFace(node)));
const { desktop, mobile } = TREE_PICTURE.sizes;

void test('a phone opens the tree with every place at full sharpness from its small pictures', (): void => {
  const drawn: number = widest * CHART_VIEW.openScale * CHART_OVERVIEW.maxDensity;
  assert.ok(!wantsSharp(mobile, drawn), String(drawn));
  assert.ok(drawn * 0.9 <= mobile.kept.art);
});

void test('a phone asks for sharp pictures when zoomed in, and a computer always has them', (): void => {
  const drawn: number = widest * CHART_VIEW.maxScale * CHART_OVERVIEW.maxDensity;
  assert.ok(wantsSharp(mobile, drawn));
  assert.ok(!wantsSharp(desktop, drawn));
});
