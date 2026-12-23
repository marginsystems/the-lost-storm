import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { Contact, Mote } from './hit-matter.ts';
import { contactFlash, motesOf } from './hit-matter.ts';
import { girthOf } from './struck-matter.ts';

const BLOW: Contact = { x: 0, z: 0, dirX: 0, dirZ: 1, material: 'flesh', weight: 0, crit: false, tint: 0xffffff };
const HUGE: Contact = { ...BLOW, girth: 0.4 };

const middle = (): number => 0.5;

function backward(motes: readonly Mote[]): number {
  return motes.filter((mote: Mote): boolean => mote.kind !== 'flash' && mote.vz < 0).length;
}

void test('a blow on a giant flashes on the side that was struck, not inside its belly', (): void => {
  assert.ok(contactFlash(HUGE).z < contactFlash(BLOW).z - 0.35);
  assert.ok(contactFlash(HUGE).y > contactFlash(BLOW).y);
});

void test('a giant bleeds back toward the hero as well as through', (): void => {
  assert.equal(backward(motesOf(BLOW, 1, middle)), 0);
  const back: number = backward(motesOf(HUGE, 1, middle));
  assert.ok(back > 4);
  assert.ok(motesOf(HUGE, 1, middle).length > motesOf(BLOW, 1, middle).length);
});

void test('only a body much larger than a man has girth', (): void => {
  const world: World = shapeArena([]);
  const plain: MonsterState = dummy(world, offset(2, 0));
  const small: number = girthOf(world, plain.id);
  assert.equal(small, 0);
  const giant: MonsterState = dummy(world, offset(3, 0));
  const { monsters } = world;
  monsters[monsters.indexOf(giant)] = { ...giant, def: { ...giant.def, scale: 1.3 } };
  assert.ok(girthOf(world, giant.id) > 0.3);
});
