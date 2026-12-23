import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { novaLook } from './ability-cues.ts';
import type { NovaBurstKit } from './nova-burst.ts';
import { createNovaBurst } from './nova-burst.ts';

function recorder(drawn: string[]): NovaBurstKit {
  const note = (name: string): (() => void) => (): void => void drawn.push(name);
  return {
    spray: note('spray'),
    surf: note('surf'),
    ring: note('ring'),
    ringTime: 0.4,
    cues: { whirl: note('whirl'), gust: note('gust'), gale: note('gale'), blaze: note('blaze') },
    mends: { pulse: note('mend') },
    shockwave: note('shockwave'),
    colorOf: (hex: string): Color => new Color(hex),
  };
}

void test('a wide burst is drawn once, in the look its skill names, and a wave of water breaks as water', (): void => {
  const skills: readonly SkillDef[] = [...loadContent().skills.values()];
  const dry: readonly SkillDef[] = skills.filter((skill: SkillDef): boolean => skill.vfx.water === null);
  assert.ok(new Set(dry.map((skill: SkillDef): string => novaLook(skill.vfx.style))).size > 3);
  for (const skill of skills) {
    const drawn: string[] = [];
    createNovaBurst(recorder(drawn))(1, 2, 3, skill);
    const look: string = novaLook(skill.vfx.style);
    if (skill.vfx.water === null) assert.deepEqual(drawn, look === 'claw' ? [] : [look], skill.id);
    else assert.deepEqual([...new Set(drawn)], ['surf', 'spray'], skill.id);
  }
});
