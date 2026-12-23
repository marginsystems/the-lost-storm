import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, MonsterDef, SkillDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { Mote } from './hit-matter.ts';
import { type FloorCrack, type Slam, slamMotes, slamOf } from './slam-matter.ts';

const content: Content = loadContent();
const HERE: Readonly<Record<'x' | 'z', number>> = { x: 4, z: 6 };
const AHEAD: Readonly<Record<'x' | 'z', number>> = { x: 0, z: 1 };

function slamBy(monster: string): Slam | null {
  const def: MonsterDef = must(content.monsters.get(monster), monster);
  const skill: SkillDef = must(content.skills.get(def.skill), def.skill);
  return slamOf({ def }, skill, HERE, AHEAD);
}

void test('only a big body that pounds the ground breaks the floor', (): void => {
  for (const heavy of ['unfinished_brute', 'hall_breaker', 'first_brute']) assert.ok(slamBy(heavy) !== null, heavy);
  for (const light of ['unfinished_taker', 'split_thrower', 'echo_healer', 'timekeeper_marshal']) assert.equal(slamBy(light), null, light);
});

void test('the floor breaks in front of the brute, where the blow lands', (): void => {
  const { x, z }: Slam = must(slamBy('unfinished_brute'), 'slam');
  assert.equal(x, HERE.x);
  assert.ok(z > HERE.z + 0.6 && z < HERE.z + 2);
});

void test('the fault runs away from the breaker, each break further, smaller and later than the last', (): void => {
  const { cracks }: Slam = must(slamBy('hall_breaker'), 'slam');
  assert.equal(must(slamBy('unfinished_brute'), 'brute').cracks.length, 1);
  assert.ok(cracks.length > 2);
  for (const [index, crack] of cracks.entries()) {
    const last: FloorCrack | undefined = cracks[index - 1];
    if (last === undefined) continue;
    assert.ok(crack.z > last.z && crack.radius < last.radius && crack.wait > last.wait, `${index}`);
  }
});

void test('a slam throws stone up and rolls dust out to every side, and a weaker machine draws less of it', (): void => {
  const slam: Slam = must(slamBy('hall_breaker'), 'slam');
  const all: Mote[] = slamMotes(slam, 1, (): number => 0.5);
  const few: Mote[] = slamMotes(slam, 0.4, (): number => 0.5);
  assert.ok(few.length < all.length * 0.6);
  assert.ok(all.some((mote: Mote): boolean => mote.kind === 'streak' && mote.vy > 3));
  const rolling: Mote[] = all.filter((mote: Mote): boolean => mote.kind === 'puff' && mote.vy < 0.5);
  for (const side of [(mote: Mote): boolean => mote.vx > 1, (mote: Mote): boolean => mote.vx < -1, (mote: Mote): boolean => mote.vz > 1, (mote: Mote): boolean => mote.vz < -1]) assert.ok(rolling.some(side));
});
