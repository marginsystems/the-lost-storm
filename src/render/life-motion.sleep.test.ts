import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { LIFE } from './life-data.ts';
import { placesFor } from './life-kinds.ts';
import type { LifeGroup } from './life-kinds.ts';
import { asleep, LIFE_MOTION, spawnGroup } from './life-motion.ts';
import type { Creature } from './life-motion.ts';

const VIEW: number = 30;

function one(kind: string): Creature {
  const group: LifeGroup = { kind, x: 0, y: 0, z: 0, count: 1, spread: 0, habit: 'perch' };
  return must(spawnGroup(must(LIFE.kinds.get(kind), kind), group, 1, 1)[0], kind);
}

void test('moths and beetles sleep only where the camera cannot see them, and a crow never does', (): void => {
  assert.ok(LIFE_MOTION.sleepBeyond > VIEW);
  for (const kind of ['moth', 'beetle', 'spider']) {
    assert.equal(asleep(one(kind), { x: VIEW, z: 0 }), false, kind);
    assert.equal(asleep(one(kind), { x: LIFE_MOTION.sleepBeyond + 2, z: 0 }), true, kind);
  }
  assert.equal(asleep(one('crow'), { x: 500, z: 0 }), false);
});

void test('the first cave has something alive near every stretch of the walk, not only at its entrance', (): void => {
  const groups: readonly LifeGroup[] = placesFor(LIFE, 'under_hall', 'zone');
  const kinds: ReadonlySet<string> = new Set<string>(groups.map((group: LifeGroup): string => group.kind));
  assert.deepEqual([...kinds].toSorted(), ['bat', 'beetle', 'moth', 'spider']);
  assert.ok(groups.filter((group: LifeGroup): boolean => group.z > 140).length > 20);
});
