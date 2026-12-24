import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, echoesOf, fieldZone, momentLibrary, QUIET, quietField, RAID, run, standAt, struck } from '../../test/moment-support.ts';
import { roadWorld } from '../../test/road-support.ts';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { MomentDef, MomentJoining, WeightedMoment } from '../content/moment-types.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import { joinChance } from './moment-joining.ts';
import type { MomentState, World } from './types.ts';

const RULE: MomentJoining = { from: 5, to: 20, perLevel: 0.25, max: 0.8 };
const ALONE: MomentJoining = { ...RULE, perLevel: 0 };
const SHIPPED: Content = loadContent();
const HALL: ZoneDef = must(SHIPPED.zones.get('hall_of_time'), 'the Hall');
const PAIR: MomentDef = { ...RAID, id: 'test_pair', turnChance: 0.5 };
const TRIALS = { seeds: 30, below: 8 } as const;
const HALL_FIGHTS = { early: 4, late: 7, last: 19, grows: 1.25 } as const;

interface Tally {
  readonly peaceful: number;
  readonly lone: number;
  readonly foes: number;
}

function wake(level: number, seed: number, joining: MomentJoining): number {
  const world: World = roadWorld({ ...fieldZone(quietField()), level: 1, levelUpTo: 20 }, { moments: { ...momentLibrary([QUIET, PAIR]), joining } });
  world.player.level = level;
  for (let skip: number = 0; skip < seed * 5; skip += 1) world.rng.next();
  const moment: MomentState = struck(world, PAIR.id);
  standAt(world, moment.pos);
  run(world, DT * 2);
  return echoesOf(world, moment).length;
}

function tally(level: number, joining: MomentJoining): Tally {
  const counts: number[] = Array.from({ length: TRIALS.seeds }, (_: unknown, seed: number): number => wake(level, seed, joining));
  const fights: number[] = counts.filter((count: number): boolean => count > 0);
  return { peaceful: 1 - fights.length / counts.length, lone: fights.filter((count: number): boolean => count === 1).length / fights.length, foes: fights.reduce((sum: number, count: number): number => sum + count, 0) / fights.length };
}

function hallFoes(level: number): number {
  const parts = must(HALL.moments, 'the storm').table.flatMap((entry: WeightedMoment): { readonly share: number; readonly foes: number }[] => {
    const def: MomentDef = must(SHIPPED.moments.defs.get(entry.moment), entry.moment);
    const count: number = def.echoes.filter((echo): boolean => echo.turns).length;
    if (count === 0 || def.turnChance === 0) return [];
    const fights: number = 1 - (1 - def.turnChance) ** count;
    const turned: number = (count * def.turnChance) / fights;
    return [{ share: entry.weight * fights, foes: turned + (count - turned) * joinChance(SHIPPED.moments.joining, level) }];
  });
  return parts.reduce((sum: number, part): number => sum + part.share * part.foes, 0) / parts.reduce((sum: number, part): number => sum + part.share, 0);
}

void test('the chance to join starts at the first level of the rule, climbs with every level, stops at its cap and is nothing outside the rule', (): void => {
  assert.deepEqual([4, 5, 6, 7, 8, 20, 21].map((level: number): number => joinChance(RULE, level)), [0, 0.25, 0.5, 0.75, 0.8, 0.8, 0]);
  assert.equal(joinChance(undefined, 7), 0);
});

void test('once one echo of a scene turns the others join it more often, and as many scenes stay peaceful as before', (): void => {
  const before: Tally = tally(7, ALONE);
  const after: Tally = tally(7, RULE);
  assert.equal(after.peaceful, before.peaceful);
  assert.ok(after.lone < before.lone / 2, `${String(before.lone)} to ${String(after.lone)}`);
  assert.ok(after.foes > before.foes);
});

void test('below its first level the rule changes nothing', (): void => {
  for (let seed: number = 0; seed < TRIALS.below; seed += 1) assert.equal(wake(4, seed, RULE), wake(4, seed, ALONE));
});

void test('in the Hall a storm fight at the level before the gate opens has at least a quarter more foes than one at level 4', (): void => {
  assert.ok(hallFoes(HALL_FIGHTS.late) >= hallFoes(HALL_FIGHTS.early) * HALL_FIGHTS.grows, `${String(hallFoes(HALL_FIGHTS.early))} to ${String(hallFoes(HALL_FIGHTS.late))}`);
  assert.ok(hallFoes(HALL_FIGHTS.last) >= hallFoes(HALL_FIGHTS.late));
});

void test('a scene in the streets of the late story turns exactly as it did', (): void => {
  const street: ZoneDef = must(SHIPPED.zones.get('bleeding_street'), 'the Bleeding Street');
  assert.equal(joinChance(SHIPPED.moments.joining, street.level), 0);
});
