import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { FIGHT_LIGHT, strikeSpot, type StrikeSpot } from './fight-light.ts';

const { strikeHeight: LOW, releaseHeight: HIGH, strikeFar: FAR }: Readonly<Record<'strikeHeight' | 'releaseHeight' | 'strikeFar', number>> = FIGHT_LIGHT;
const skills: ReadonlyMap<string, SkillDef> = loadContent().skills;

function spotOf(id: string): StrikeSpot {
  return strikeSpot(must(skills.get(id), id));
}

void test('the light of a blow stands low and in front, where the fists land, not inside the one who strikes', (): void => {
  for (const id of ['brute_haymaker', 'breaker_fault', 'taker_snatch']) {
    const { ahead, height }: StrikeSpot = spotOf(id);
    assert.ok(ahead > 0.6 && ahead <= FAR, `${id} strikes ${ahead} ahead`);
    assert.equal(height, LOW, id);
  }
});

void test('a throw lights the hand that threw, up where the hand is', (): void => {
  const { ahead, height }: StrikeSpot = spotOf('split_stones');
  assert.ok(ahead > 0);
  assert.equal(height, HIGH);
});

void test('a wide burst around the caster keeps its light on the caster', (): void => {
  assert.deepEqual(spotOf('echo_healing_pulse'), { ahead: 0, height: HIGH });
});
