import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { createNovaBurst } from './nova-burst.ts';

const NOTHING = (): void => undefined;

function sweptIn(id: string): Color {
  const skill: SkillDef = must(loadContent().skills.get(id), id);
  const seen: Color[] = [];
  createNovaBurst({
    spray: NOTHING,
    surf: NOTHING,
    ring: NOTHING,
    ringTime: 0.4,
    cues: { whirl: (_x: number, _z: number, _radius: number, color: Color): void => void seen.push(color), gust: NOTHING, gale: NOTHING, blaze: NOTHING },
    mends: { pulse: NOTHING },
    shockwave: NOTHING,
    colorOf: (hex: string): Color => new Color(hex),
  })(1, 2, 3, skill);
  return must(seen[0], 'sweep');
}

void test('a heavy swing that brings lightning down lights the floor electric blue, not white', (): void => {
  const thunder: Color = sweptIn('thunderhead');
  assert.ok(thunder.b > thunder.r * 2);
});
