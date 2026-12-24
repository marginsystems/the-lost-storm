import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { ContentError } from './read.ts';
import { REEL_LIMITS, rigReel, type RigReel } from './rig-reel.ts';
import type { MonsterDef, RigDef } from './types.ts';

const REEL: Readonly<Record<string, unknown>> = { tipDegrees: 18, sag: 0.2, long: 1, wide: 0.3 };
const FIRST_BEASTS: readonly string[] = ['wolf', 'rat', 'spider', 'weaver', 'cave_wasp', 'sporecap'];
const { rigs, monsters } = loadContent();

void test('a reel tells how far a staggered body is tipped, how low it sags and how long and wide it stands', (): void => {
  assert.deepEqual(rigReel(REEL, 'reel'), { tip: Math.PI / 10, sag: 0.2, long: 1, wide: 0.3 });
});

void test('a reel that tips nothing, throws the body over or flattens it is refused', (): void => {
  for (const wrong of [{ tipDegrees: 0 }, { tipDegrees: REEL_LIMITS.degrees + 1 }, { sag: REEL_LIMITS.sag + 0.1 }, { long: -1 }, { wide: -1 }]) {
    assert.throws((): unknown => rigReel({ ...REEL, ...wrong }, 'reel'), ContentError, JSON.stringify(wrong));
  }
});

interface Reeler {
  readonly rig: RigDef;
  readonly reel: RigReel;
}

function reelOf(id: string): Reeler {
  const monster: MonsterDef | undefined = monsters.get(id);
  const rig: RigDef | undefined = monster === undefined ? undefined : rigs.get(monster.rig);
  if (rig?.reel === undefined) throw new Error(`${id} does not reel`);
  return { rig, reel: rig.reel };
}

void test('every beast of the first caves reels, most of all those with no hit clip', (): void => {
  const all: readonly Reeler[] = FIRST_BEASTS.map(reelOf);
  const walkers: readonly Reeler[] = all.filter(({ rig }: Reeler): boolean => rig.lift === 0);
  const bare: readonly number[] = walkers.filter(({ rig }: Reeler): boolean => rig.clips.hit.length === 0).map(({ reel }: Reeler): number => reel.tip);
  const clipped: readonly number[] = walkers.filter(({ rig }: Reeler): boolean => rig.clips.hit.length > 0).map(({ reel }: Reeler): number => reel.tip);
  assert.ok(bare.length >= 2 && clipped.length >= 2);
  assert.ok(Math.min(...bare) > Math.max(...clipped));
  for (const { rig, reel } of walkers) assert.ok(reel.long > 0 && reel.wide > 0, rig.id);
});
