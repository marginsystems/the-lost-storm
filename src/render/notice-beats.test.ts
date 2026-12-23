import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import type { NoticeBeat, NoticeBeats } from './notice-beats.ts';
import { createNoticeBeats, NOTICE, noticeDelay, rearedFrom } from './notice-beats.ts';

const DT: number = 1 / 60;

interface Pack {
  readonly world: World;
  readonly near: MonsterState;
  readonly far: MonsterState;
}

function pack(): Pack {
  const world: World = shapeArena([]);
  const far: MonsterState = dummy(world, offset(9, 0));
  const near: MonsterState = dummy(world, offset(4, 0));
  for (const monster of [near, far]) {
    monster.aggro = true;
    monster.spawnTime = 0;
  }
  return { world, near, far };
}

function roused(...monsters: readonly MonsterState[]): WorldEvent[] {
  return monsters.map((monster: MonsterState): WorldEvent => ({ type: 'aggro', monsterId: monster.id }));
}

function beatsOver(beats: NoticeBeats, world: World, span: number): number[] {
  const ids: number[] = [];
  for (let passed: number = 0; passed < span; passed += DT) ids.push(...beats.step(DT, world).map((beat: NoticeBeat): number => beat.monster.id));
  return ids;
}

void test('the nearest enemy notices at once and the rest of the pack follows it', (): void => {
  const { world, near, far } = pack();
  const beats: NoticeBeats = createNoticeBeats();
  beats.handle(roused(far, near), world);
  assert.deepEqual(beats.step(DT, world).map((beat: NoticeBeat): number => beat.monster.id), [near.id]);
  assert.deepEqual(beatsOver(beats, world, NOTICE.longest + DT * 2), [far.id]);
});

void test('a big pack has all noticed before long', (): void => {
  for (let place: number = 0; place < 30; place += 1) assert.ok(noticeDelay(place, place * 7) <= NOTICE.longest);
  assert.equal(noticeDelay(0, 5), 0);
});

void test('an enemy rears away from the hero it saw', (): void => {
  const { world, near } = pack();
  const from = rearedFrom(near, world.player.pos);
  assert.ok(from.x * (near.pos.x - world.player.pos.x) + from.z * (near.pos.z - world.player.pos.z) > 0);
  assert.ok(Math.abs(Math.hypot(from.x, from.z) - 1) < 1e-9);
  assert.ok(Math.abs(Math.hypot(rearedFrom(near, near.pos).x, rearedFrom(near, near.pos).z) - 1) < 1e-9);
});

void test('an enemy that dies, calms down or leaves with its zone before its turn keeps still', (): void => {
  const { world, near, far } = pack();
  const beats: NoticeBeats = createNoticeBeats();
  beats.handle(roused(near, far), world);
  near.alive = false;
  far.aggro = false;
  assert.deepEqual(beatsOver(beats, world, 1), []);
  near.alive = far.aggro = true;
  world.time += NOTICE.settled;
  beats.handle(roused(near, far), world);
  beats.clear();
  assert.deepEqual(beatsOver(beats, world, 1), []);
});

void test('an enemy that loses the hero and finds them again at once does not rear a second time', (): void => {
  const { world, near } = pack();
  const beats: NoticeBeats = createNoticeBeats();
  beats.handle(roused(near), world);
  assert.deepEqual(beatsOver(beats, world, 0.1), [near.id]);
  world.time += NOTICE.settled / 2;
  beats.handle(roused(near), world);
  assert.deepEqual(beatsOver(beats, world, 0.1), []);
  world.time += NOTICE.settled;
  beats.handle(roused(near), world);
  assert.deepEqual(beatsOver(beats, world, 0.1), [near.id]);
});
