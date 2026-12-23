import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillTreeNodeDef } from '../../sim/content/types.ts';
import type { TakenWatch } from './tree-take.ts';
import { createTakenWatch, TREE_TAKE } from './tree-take.ts';

const content: Content = loadContent();
const find = (id: string): SkillTreeNodeDef | undefined => content.skillTree.find((node: SkillTreeNodeDef): boolean => node.id === id);
const [first, second, third] = content.skillTree.map((node: SkillTreeNodeDef): string => node.id);
const ids = (nodes: readonly SkillTreeNodeDef[]): readonly string[] => nodes.map((node: SkillTreeNodeDef): string => node.id);

void test('a place taken in the tree lights up once, when the point is really spent', (): void => {
  assert.ok(first !== undefined && second !== undefined);
  const watch: TakenWatch = createTakenWatch(find, (): number => 0);
  watch.ask(second);
  assert.deepEqual(ids(watch.step([first])), []);
  assert.deepEqual(ids(watch.step([first, second])), [second]);
  assert.deepEqual(ids(watch.step([first, second])), []);
});

void test('a build that is loaded gives no light, even one of a single point', (): void => {
  assert.ok(first !== undefined && second !== undefined && third !== undefined);
  const watch: TakenWatch = createTakenWatch(find, (): number => 0);
  assert.deepEqual(ids(watch.step([])), []);
  assert.deepEqual(ids(watch.step([first])), []);
  assert.deepEqual(ids(watch.step([first, second, third])), []);
});

void test('a point that was refused is forgotten, so the same place in a build loaded later stays dark', (): void => {
  assert.ok(first !== undefined);
  let now: number = 0;
  const watch: TakenWatch = createTakenWatch(find, (): number => now);
  watch.ask(first);
  assert.deepEqual(ids(watch.step([])), []);
  now = TREE_TAKE.waitMs + 1;
  assert.deepEqual(ids(watch.step([first])), []);
});

void test('two places taken at once both light up', (): void => {
  assert.ok(first !== undefined && second !== undefined);
  const watch: TakenWatch = createTakenWatch(find, (): number => 0);
  watch.ask(first);
  watch.ask(second);
  assert.deepEqual(ids(watch.step([first, second])), [first, second]);
});
