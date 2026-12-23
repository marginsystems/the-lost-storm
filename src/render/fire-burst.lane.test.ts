import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { struckLane } from './fire-burst.ts';

const skills: ReadonlyMap<string, SkillDef> = loadContent().skills;

void test('a lane struck out of the floor lights up where the weapon lands, not inside the body that struck it', (): void => {
  const struck: readonly string[] = [...skills.values()].filter((skill: SkillDef): boolean => skill.vfx.burn !== null && struckLane(skill)).map(({ id }: SkillDef): string => id);
  assert.deepEqual(struck, ['breaker_fault']);
});

void test('a thrown fire and a lane that travels keep their own flash', (): void => {
  for (const id of ['fire_burst', 'thunderclap_gathered', 'firewall_segment']) assert.ok(!struckLane(must(skills.get(id), id)));
});
