import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { MonsterDef, RigDef } from './types.ts';

const { rigs, monsters } = loadContent();
const EARLY: readonly string[] = ['rat', 'spider', 'weaver', 'sporecap', 'cave_wasp', 'wolf', 'bat'];

void test('a rig that flexes names a head to throw and a spine to bend', (): void => {
  const flexing: readonly RigDef[] = [...rigs.values()].filter((rig: RigDef): boolean => rig.flex !== undefined);
  assert.ok(flexing.length > 10);
  for (const { id, flex } of flexing) {
    const { head = [], torso = [] }: Readonly<Record<string, readonly string[]>> = flex ?? {};
    assert.equal(head.length, 1, id);
    assert.ok(torso.length > 0, id);
  }
});

void test('the beasts of the first caves bend when they are struck', (): void => {
  for (const id of EARLY) {
    const monster: MonsterDef | undefined = monsters.get(id);
    assert.ok(monster !== undefined && rigs.get(monster.rig)?.flex !== undefined, id);
  }
});
