import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import type { Content, SkillDef } from './types.ts';

const CONTENT: Content = loadContent();
const HEAVY: readonly string[] = ['unfinished_heavy', 'still_heavy'];

void test('both heavy bodies can play every blow that leaps, for the live game gives those blows to bosses on either', (): void => {
  const leaping: readonly SkillDef[] = [...CONTENT.skills.values()].filter((skill: SkillDef): boolean => skill.animation === 'leap');
  assert.ok(leaping.length > 0);
  for (const id of HEAVY) assert.ok(must(CONTENT.rigs.get(id), id).clips.actions['leap'] !== undefined, `${id} cannot play ${leaping.map((skill: SkillDef): string => skill.id).join(', ')}`);
});
