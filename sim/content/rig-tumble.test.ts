import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { ContentError } from './read.ts';
import { rigTumble, type RigTumble } from './rig-tumble.ts';
import type { MonsterDef, RigDef } from './types.ts';

const TOSS: Readonly<Record<string, unknown>> = { land: 0.5, hop: 0.4, reach: 1, spin: 1.5 };
const FIRST_BEASTS: readonly string[] = ['wolf', 'rat', 'bat', 'spider', 'weaver', 'cave_wasp', 'sporecap'];
const { rigs, monsters } = loadContent();

void test('a tumble tells when the body lands, how high and how far round it goes, and which way it falls', (): void => {
  assert.deepEqual(rigTumble(TOSS, 'tumble'), { ...TOSS, fallsToward: null });
  assert.equal(rigTumble({ ...TOSS, fallsTowardDegrees: 90 }, 'tumble').fallsToward, Math.PI / 2);
});

void test('a tumble that never lands, never leaves the floor, has no size or turns past half a round is refused', (): void => {
  for (const wrong of [{ land: 0 }, { land: 1.1 }, { hop: 0 }, { reach: 0 }, { spin: -1 }, { spin: 4 }]) {
    assert.throws((): unknown => rigTumble({ ...TOSS, ...wrong }, 'tumble'), ContentError, JSON.stringify(wrong));
  }
});

void test('every beast of the first caves is thrown when it is slain', (): void => {
  for (const id of FIRST_BEASTS) {
    const monster: MonsterDef | undefined = monsters.get(id);
    const tumble: RigTumble | undefined = monster === undefined ? undefined : rigs.get(monster.rig)?.tumble;
    assert.ok(tumble !== undefined, id);
  }
});

void test('a body that tumbles has a death clip to tumble in and does not also fall apart', (): void => {
  const thrown: readonly RigDef[] = [...rigs.values()].filter((rig: RigDef): boolean => rig.tumble !== undefined);
  assert.ok(thrown.length > 0);
  for (const { id, clips, loose } of thrown) {
    assert.ok(clips.death.length > 0, id);
    assert.equal(loose, undefined, id);
  }
});
