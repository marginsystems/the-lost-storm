import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { loadHints } from './content/hints.ts';
import type { HintDef, HintsDef } from './content/hints.ts';
import { createHintState, HINTS, stepHints } from './hints.ts';
import type { HintInput, HintState } from './hints.ts';
import type { MonsterState, World } from './world/types.ts';

const PEACE: HintInput = { enabled: true, events: [], open: new Set(), fighting: false };
const FIGHT: HintInput = { ...PEACE, fighting: true };

interface Lesson {
  readonly defs: HintsDef;
  readonly world: World;
  readonly state: HintState;
  readonly step: (input: HintInput) => string | null;
}

function lesson(...unseen: readonly string[]): Lesson {
  const world: World = worldIn(loadContent(), 'hall_of_time', 1);
  const defs: HintsDef = loadHints(world.content);
  const foe: MonsterState = must(world.monsters[0], 'a Hall monster');
  world.monsters = [foe];
  foe.aggro = true;
  foe.pos = { x: world.player.pos.x + 3, z: world.player.pos.z };
  world.player.learned.push('dodge_roll');
  world.player.bar[5] = 'dodge_roll';
  world.player.skillPoints = 1;
  const state: HintState = createHintState(defs.hints.map((hint: HintDef): string => hint.id).filter((id: string): boolean => !unseen.includes(id)));
  return {
    defs,
    world,
    state,
    step: (input: HintInput): string | null => {
      stepHints(defs, world, state, input);
      return state.active;
    },
  };
}

void test('the tree is not offered in a fight, and is as soon as the fight is over', (): void => {
  const { step } = lesson('skill_point');
  assert.equal(step(FIGHT), null);
  assert.equal(step(PEACE), 'skill_point');
});

void test('a fight takes the tree off the screen and lets the roll be taught in its place', (): void => {
  const { state, step } = lesson('skill_point', 'roll');
  assert.equal(step(PEACE), 'skill_point');
  assert.equal(step(FIGHT), null);
  assert.equal(step(FIGHT), 'roll');
  assert.ok(!state.seen.has('skill_point'));
});

void test('an errand that steps aside comes back with only the time it had left', (): void => {
  const { world, state, step } = lesson('skill_point');
  world.player.level = 4;
  step(PEACE);
  world.time += HINTS.maxShowSeconds - 1;
  step(PEACE);
  assert.equal(step(FIGHT), null);
  world.time += HINTS.maxShowSeconds;
  assert.equal(step(PEACE), 'skill_point');
  world.time += 2;
  assert.equal(step(PEACE), null);
  assert.ok(state.seen.has('skill_point'));
});
