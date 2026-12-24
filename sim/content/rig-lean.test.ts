import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { ContentError } from './read.ts';
import { LEAN_LIMITS, rigLean, type RigLean } from './rig-lean.ts';
import type { MonsterDef, RigDef } from './types.ts';

const FLYERS: readonly string[] = ['bat', 'cave_wasp'];
const RUNNERS: readonly string[] = ['wolf', 'rat', 'spider'];
const { rigs, monsters } = loadContent();

function leanOf(id: string): RigLean | undefined {
  const monster: MonsterDef | undefined = monsters.get(id);
  return monster === undefined ? undefined : rigs.get(monster.rig)?.lean;
}

void test('a lean tells how far a body pitches into its speed, banks in a turn and drifts while it hovers', (): void => {
  assert.deepEqual(rigLean({ pitchDegrees: 18, bankDegrees: 9, drift: 0.1 }, 'lean'), { pitch: Math.PI / 10, bank: Math.PI / 20, drift: 0.1 });
  assert.deepEqual(rigLean({}, 'lean'), { pitch: 0, bank: 0, drift: 0 });
});

void test('a lean that would lay the body flat, or carry it off its place, is refused', (): void => {
  for (const wrong of [{ pitchDegrees: LEAN_LIMITS.degrees + 1 }, { bankDegrees: -1 }, { drift: LEAN_LIMITS.drift + 0.01 }]) {
    assert.throws((): unknown => rigLean(wrong, 'lean'), ContentError, JSON.stringify(wrong));
  }
});

void test('the first flyers pitch, bank and drift; the first runners bank and stay on the ground', (): void => {
  for (const id of FLYERS) {
    const lean: RigLean | undefined = leanOf(id);
    assert.ok(lean !== undefined && lean.pitch > 0 && lean.bank > 0 && lean.drift > 0, id);
  }
  for (const id of RUNNERS) assert.ok((leanOf(id)?.bank ?? 0) > 0, id);
  for (const { id, lift, lean } of [...rigs.values()].filter((rig: RigDef): boolean => rig.lean !== undefined)) assert.ok(lift > 0 || lean?.drift === 0, id);
});
