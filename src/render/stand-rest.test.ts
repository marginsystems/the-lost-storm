import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip } from 'three';
import type { RestClipSet } from './character-library.ts';
import type { RestAsk, RestCue, StandRest } from './stand-rest.ts';
import { createStandRest, STAND_REST } from './stand-rest.ts';

const DT: number = 1 / 60;

function clip(name: string, seconds: number): AnimationClip {
  return new AnimationClip(name, seconds, []);
}

const SET: RestClipSet = {
  enter: clip('enter', 1.2),
  loop: clip('loop', 10),
  moments: [{ clip: clip('hair', 3), free: ['hand_l'] }, { clip: clip('look', 3), free: [] }, { clip: clip('blade', 3), free: [] }],
};

function ask(change: Partial<RestAsk> = {}): RestAsk {
  return { set: SET, holding: (): boolean => false, still: false, ...change };
}

function dice(values: readonly number[]): () => number {
  let next: number = 0;
  return (): number => {
    const value: number = values[next % values.length] ?? 0;
    next += 1;
    return value;
  };
}

function played(rest: StandRest, seconds: number, asked: RestAsk = ask()): string[] {
  const names: string[] = [];
  for (let elapsed: number = 0; elapsed < seconds; elapsed += DT) {
    const cue: RestCue | null = rest.step(DT, asked);
    const name: string = cue?.clip.name ?? 'ready';
    if (names.at(-1) !== name) names.push(name);
  }
  return names;
}

void test('a calm body keeps its ready stand first, then steps into the resting loop', (): void => {
  const rest: StandRest = createStandRest((): number => 0.5, false);
  assert.deepEqual(played(rest, STAND_REST.calm - 0.1), ['ready']);
  assert.deepEqual(played(rest, 3), ['ready', 'enter', 'loop']);
});

void test('an action starts the calm time over', (): void => {
  const rest: StandRest = createStandRest((): number => 0.5, false);
  assert.deepEqual(played(rest, STAND_REST.calm + 2).at(-1), 'loop');
  rest.reset();
  assert.deepEqual(played(rest, STAND_REST.calm - 0.1), ['ready']);
});

void test('the step in and every moment play once, and the loop repeats', (): void => {
  const rest: StandRest = createStandRest((): number => 0.5, false);
  const once: Map<string, boolean> = new Map<string, boolean>();
  for (let elapsed: number = 0; elapsed < 40; elapsed += DT) {
    const cue: RestCue | null = rest.step(DT, ask());
    if (cue !== null) once.set(cue.clip.name, cue.once);
  }
  assert.equal(once.get('enter'), true);
  assert.equal(once.get('loop'), false);
  assert.ok([...once].some(([name, single]: [string, boolean]): boolean => name !== 'enter' && name !== 'loop' && single));
});

void test('moments come apart from each other and never twice in a row', (): void => {
  const rest: StandRest = createStandRest(dice([0.1, 0.1, 0.9, 0.4, 0.2, 0.7]), true);
  const moments: readonly string[] = played(rest, 240).filter((name: string): boolean => name !== 'loop');
  assert.ok(moments.length > 10);
  assert.equal(moments.some((name: string, index: number): boolean => name === moments[index - 1]), false);
  assert.equal(new Set<string>(moments).size, 3);
});

void test('a moment that needs a free hand waits while that hand holds something', (): void => {
  const rest: StandRest = createStandRest((): number => 0, true);
  const shield: RestAsk = ask({ holding: (socket: string): boolean => socket === 'hand_l' });
  assert.equal(played(rest, 200, shield).includes('hair'), false);
});

void test('picking up a shield in the middle of a hair flick returns to the resting loop', (): void => {
  const rest: StandRest = createStandRest((): number => 0, true);
  assert.equal(played(rest, STAND_REST.settledFirst[0] + 0.5).at(-1), 'hair');
  assert.equal(rest.step(DT, ask({ holding: (): boolean => true }))?.clip.name, 'loop');
});

void test('reduced motion keeps the resting stance and leaves the moments out', (): void => {
  const rest: StandRest = createStandRest((): number => 0.5, false);
  assert.deepEqual(played(rest, 120, ask({ still: true })), ['ready', 'enter', 'loop']);
});

void test('a settled body rests from the first frame', (): void => {
  const rest: StandRest = createStandRest((): number => 0.5, true);
  assert.equal(rest.step(DT, ask())?.clip.name, 'loop');
});

void test('changing the held weapon while resting goes straight to the new resting loop', (): void => {
  const rest: StandRest = createStandRest((): number => 0, true);
  const other: RestClipSet = { enter: clip('other_enter', 1), loop: clip('other_loop', 8), moments: [] };
  assert.equal(played(rest, STAND_REST.settledFirst[0] + 0.5).at(-1), 'hair');
  assert.deepEqual(played(rest, 60, ask({ set: other })), ['other_loop']);
});

void test('a body with no resting clips is left on its own idle', (): void => {
  const rest: StandRest = createStandRest((): number => 0.5, false);
  assert.deepEqual(played(rest, 60, ask({ set: undefined })), ['ready']);
});
