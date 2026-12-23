import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wakeMoment } from '../../sim/world/moments.ts';
import type { MomentState, MonsterState, World } from '../../sim/world/types.ts';
import { echoesOf, fieldWorld, RAID, struck } from '../../test/moment-support.ts';
import { fallPieces } from './fall-pieces.ts';
import { CHAR, STAIN_LOOKS, stainOf } from './ground-stains.ts';
import type { Mote } from './hit-matter.ts';
import { HIT_LOOKS, motesOf } from './hit-matter.ts';
import { matterOf, STORM_MATTER } from './struck-matter.ts';

const FULL = (): number => 0.5;

function blue(mote: Mote): boolean {
  return (mote.color & 0xff) > ((mote.color >> 16) & 0xff);
}

void test('a body made of storm is struck as storm, whatever it was, and stays so once it is slain', (): void => {
  const world: World = fieldWorld();
  const moment: MomentState = struck(world, RAID.id);
  wakeMoment(world, moment, true);
  const [echo]: readonly MonsterState[] = echoesOf(world, moment);
  assert.ok(echo !== undefined);
  assert.equal(matterOf(world, echo.id, 'flesh'), 'storm');
  echo.alive = false;
  assert.equal(matterOf(world, echo.id, 'flesh'), 'storm');
});

void test('every other body is struck as what it is made of, and a missing one as asked', (): void => {
  const world: World = fieldWorld();
  for (const monster of world.monsters) assert.equal(matterOf(world, monster.id, 'bone'), monster.def.bodyMaterial);
  assert.equal(matterOf(world, -1, 'bone'), 'bone');
});

void test('storm sheds cold light when it is hit and when it falls, never anything red', (): void => {
  const hit: readonly Mote[] = motesOf({ x: 0, z: 0, dirX: 1, dirZ: 0, material: 'storm', weight: 0.4, crit: false, tint: 0xffffff }, 1, FULL).filter((mote: Mote): boolean => mote.kind !== 'flash');
  const fall: readonly Mote[] = fallPieces({ x: 0, z: 0, dirX: 1, dirZ: 0, material: 'storm', big: 0 }, 1, FULL);
  assert.equal(HIT_LOOKS.storm, STORM_MATTER);
  assert.ok(hit.length > 0 && fall.length > 0);
  assert.ok([...hit, ...fall].every(blue));
});

void test('a struck echo leaves the floor clean and a slain one only a scorch', (): void => {
  assert.equal(stainOf('storm', false, 'none'), null);
  assert.equal(stainOf('storm', true, 'none'), CHAR);
  assert.equal(stainOf('flesh', false, 'none'), STAIN_LOOKS.flesh);
  assert.equal(stainOf('flesh', true, 'burn'), CHAR);
});
