import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { ContentError } from './read.ts';
import { GATHER_LIMITS, rigGather } from './rig-gather.ts';
import type { MonsterDef } from './types.ts';

const FIRST_ENEMIES: readonly string[] = ['wolf', 'rat', 'bat', 'spider', 'weaver', 'cave_wasp', 'sporecap', 'risen_thrall', 'bone_hurler'];
const { rigs, monsters } = loadContent();

void test('a gather tells how low a body crouches, how far it draws back, dips its head, leans, arches and coils', (): void => {
  assert.deepEqual(rigGather({ crouch: 0.2, back: 0.1, dipDegrees: 18, leanDegrees: 9, archDegrees: 18, coilDegrees: 9 }, 'gather'), { crouch: 0.2, back: 0.1, dip: Math.PI / 10, lean: Math.PI / 20, arch: Math.PI / 10, coil: Math.PI / 20 });
  assert.deepEqual(rigGather({ crouch: 0.2 }, 'gather'), { crouch: 0.2, back: 0, dip: 0, lean: 0, arch: 0, coil: 0 });
});

void test('a gather that would flatten the body, or draw it away from where it stands, is refused', (): void => {
  for (const wrong of [{ crouch: GATHER_LIMITS.crouch + 0.1 }, { back: GATHER_LIMITS.back + 0.1 }, { crouch: -0.1 }, { dipDegrees: 40 }, { leanDegrees: 40 }, { archDegrees: 40 }, { coilDegrees: 40 }]) {
    assert.throws((): unknown => rigGather(wrong, 'gather'), ContentError, JSON.stringify(wrong));
  }
});

void test('every enemy a new player meets first gathers before it strikes', (): void => {
  for (const id of FIRST_ENEMIES) {
    const monster: MonsterDef | undefined = monsters.get(id);
    assert.ok(monster !== undefined && rigs.get(monster.rig)?.gather !== undefined, id);
  }
});
