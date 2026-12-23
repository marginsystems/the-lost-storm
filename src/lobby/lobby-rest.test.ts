import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Group } from 'three';
import type { RestClipSet } from '../render/character-library.ts';
import { STAND_REST } from '../render/stand-rest.ts';
import type { LobbyRest } from './lobby-rest.ts';
import { createLobbyRest } from './lobby-rest.ts';

const DT: number = 1 / 60;
const LARGEST_STEP: number = 0.15;

const LOOP: AnimationClip = new AnimationClip('loop', 10, []);
const HAIR: AnimationClip = new AnimationClip('hair', 3, []);
const BARE: AnimationClip = new AnimationClip('bare', 10, []);
const SET: RestClipSet = { enter: new AnimationClip('enter', 1, []), loop: LOOP, moments: [{ clip: HAIR, free: [] }] };

interface Stage {
  readonly mixer: AnimationMixer;
  readonly rest: LobbyRest;
  readonly weight: (clip: AnimationClip) => number;
}

function stage(): Stage {
  const mixer: AnimationMixer = new AnimationMixer(new Group());
  const rest: LobbyRest = createLobbyRest({ mixer, holding: (): boolean => false }, (): number => 0);
  const weight = (clip: AnimationClip): number => {
    const action = mixer.existingAction(clip);
    return action === null || !action.isScheduled() ? 0 : action.getEffectiveWeight();
  };
  return { mixer, rest, weight };
}

void test('a moment fades in over the resting loop and back out, with the weights always adding up to a whole pose', (): void => {
  const { mixer, rest, weight } = stage();
  rest.cut({ idle: LOOP, rest: SET });
  assert.equal(weight(LOOP), 1);
  let before: number = 0;
  let highest: number = 0;
  for (let elapsed: number = 0; elapsed < STAND_REST.settledFirst[0] + 4; elapsed += DT) {
    rest.step(DT, 1, false);
    mixer.update(DT);
    const now: number = weight(HAIR);
    assert.ok(Math.abs(now - before) < LARGEST_STEP);
    assert.ok(Math.abs(now + weight(LOOP) - 1) < 1e-6);
    highest = Math.max(highest, now);
    before = now;
  }
  assert.equal(highest, 1);
  assert.equal(before, 0);
});

void test('an emote takes the pose over by its share, and no new moment starts under it', (): void => {
  const { rest, weight } = stage();
  rest.cut({ idle: LOOP, rest: SET });
  assert.equal(rest.interrupted, false);
  for (let elapsed: number = 0; elapsed < STAND_REST.settledFirst[0] + 2; elapsed += DT) rest.step(DT, 0.25, false);
  assert.equal(rest.interrupted, true);
  assert.equal(weight(HAIR), 0);
  assert.equal(weight(LOOP), 0.25);
});

void test('changing clothes in the middle of a moment leaves it playing', (): void => {
  const { rest, weight } = stage();
  rest.cut({ idle: LOOP, rest: SET });
  for (let elapsed: number = 0; elapsed < STAND_REST.settledFirst[0] + 1; elapsed += DT) rest.step(DT, 1, false);
  assert.equal(weight(HAIR), 1);
  rest.turnTo({ idle: LOOP, rest: SET });
  assert.equal(weight(HAIR), 1);
});

void test('putting the weapon away fades to the other stance instead of cutting to it', (): void => {
  const { rest, weight } = stage();
  rest.cut({ idle: LOOP, rest: SET });
  rest.step(DT, 1, false);
  rest.turnTo({ idle: BARE, rest: undefined });
  assert.equal(weight(LOOP), 1);
  for (let elapsed: number = 0; elapsed < STAND_REST.loopFade / 2; elapsed += DT) rest.step(DT, 1, false);
  assert.ok(weight(BARE) > 0.2 && weight(BARE) < 0.8);
  for (let elapsed: number = 0; elapsed < STAND_REST.loopFade; elapsed += DT) rest.step(DT, 1, false);
  assert.equal(weight(BARE), 1);
  assert.equal(weight(LOOP), 0);
});

void test('measuring the feet shows one clip alone and then puts the fade back', (): void => {
  const { rest, weight } = stage();
  rest.cut({ idle: LOOP, rest: SET });
  rest.step(DT, 1, false);
  rest.turnTo({ idle: BARE, rest: undefined });
  rest.step(DT * 4, 1, false);
  const shown: number = weight(BARE);
  rest.solo(BARE);
  assert.deepEqual([weight(BARE), weight(LOOP)], [1, 0]);
  rest.show();
  assert.equal(weight(BARE), shown);
});
