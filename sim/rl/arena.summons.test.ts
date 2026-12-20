import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, SkillTreeNodeDef } from '../content/types.ts';
import { createRng, type Rng } from '../rng.ts';
import { benchHero } from './arena.ts';

void test('training bars sample the company once regardless of its two unlocks', (): void => {
  const content: Content = loadContent();
  const before: Content = { ...content, skillTree: content.skillTree.map((node: SkillTreeNodeDef): SkillTreeNodeDef => node.id === 'first_echo' ? { ...node, unlock: null } : node) };
  const seen: Set<string> = new Set<string>();
  for (let seed: number = 0; seed < 512; seed += 1) {
    const previous: Rng = createRng(seed);
    const current: Rng = createRng(seed);
    const oldHero = benchHero(before, previous, 10);
    const hero = benchHero(content, current, 10);
    assert.equal(current.state(), previous.state());
    assert.deepEqual(hero, oldHero);
    const calls = hero.bar.filter((id: string | null): boolean => id === 'echo_company');
    assert.ok(calls.length <= 1);
    for (const id of calls) if (id !== null) seen.add(id);
  }
  assert.deepEqual([...seen], ['echo_company']);
});
