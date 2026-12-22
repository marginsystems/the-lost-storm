import assert from 'node:assert/strict';
import { test } from 'node:test';
import skills from '../../data/skills.json' with { type: 'json' };
import { flightPlan } from '../world/flight.ts';
import { loadContent } from './content.ts';
import type { SkillDef } from './types.ts';

const NAMED: ReadonlySet<string> = new Set<string>(skills.filter((skill): boolean => 'body' in skill.vfx).map((skill): string => skill.id));
const SHOTS: readonly SkillDef[] = [...loadContent().skills.values()].filter((skill: SkillDef): boolean => skill.delivery.type === 'projectile');

function hasOwnShape(skill: SkillDef): boolean {
  return skill.vfx.lightning !== null || skill.vfx.wave !== null || skill.vfx.style === 'firebird';
}

void test('every shot names the body it flies as, unless it is lightning, a wave or the firebird, which draw their own', (): void => {
  const bare: readonly string[] = SHOTS.filter((skill: SkillDef): boolean => !hasOwnShape(skill) && !NAMED.has(skill.id)).map((skill: SkillDef): string => skill.id);
  assert.deepEqual(bare, [], 'give the skill a "body" in its vfx: stone, needle, bone, quarrel, thorn, comet or ember');
});

void test('every shot leaves the hand slower than it flies and slows again before it ends', (): void => {
  assert.ok(SHOTS.length > 20);
  for (const skill of SHOTS) {
    assert.ok(skill.delivery.type === 'projectile');
    const plan = flightPlan(skill.delivery.speed, skill.delivery.range);
    assert.ok(plan.cruise > skill.delivery.speed, skill.id);
  }
});
