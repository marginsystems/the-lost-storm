import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import type { Mote } from './hit-matter.ts';
import type { NoticeBeat } from './notice-beats.ts';
import { rearedFrom } from './notice-beats.ts';
import { leaveShake, NOTICE_SHAKE, shakeMotes, takeShakes } from './notice-shake.ts';

const middle = (): number => 0.5;

function noticing(): NoticeBeat {
  const world: World = shapeArena([]);
  const monster: MonsterState = dummy(world, offset(5, 0));
  return { monster, from: rearedFrom(monster, world.player.pos) };
}

function along({ monster, from }: NoticeBeat, mote: Mote): number {
  return (mote.x - monster.pos.x) * from.x + (mote.z - monster.pos.z) * from.z;
}

void test('an enemy that notices the hero in the rain shakes it off its shoulders and breathes out toward the hero', (): void => {
  const beat: NoticeBeat = noticing();
  const motes: Mote[] = shakeMotes(beat, 'flesh', true, 1, middle);
  const breath: Mote[] = motes.filter((mote: Mote): boolean => mote.kind === 'puff');
  assert.ok(motes.length > breath.length && breath.length > 0);
  for (const mote of breath) {
    assert.ok(along(beat, mote) < 0);
    assert.ok(mote.vx * beat.from.x + mote.vz * beat.from.z < 0);
  }
  for (const mote of motes) assert.ok(mote.cover > 0, 'nothing it throws is a spark');
});

void test('bones do not breathe, and a dry place gives dust instead of drops', (): void => {
  const beat: NoticeBeat = noticing();
  assert.ok(shakeMotes(beat, 'bone', true, 1, middle).every((mote: Mote): boolean => mote.kind === 'streak'));
  assert.ok(shakeMotes(beat, 'flesh', false, 1, middle).every((mote: Mote): boolean => mote.kind === 'puff'));
});

void test('a crowd that notices at once is taken in one go and never piles up', (): void => {
  takeShakes();
  const beat: NoticeBeat = noticing();
  const most: number = NOTICE_SHAKE.most;
  for (let left: number = 0; left < most * 2; left += 1) leaveShake(beat);
  assert.equal(takeShakes().length, most);
  assert.equal(takeShakes().length, 0);
});
