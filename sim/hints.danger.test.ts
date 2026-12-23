import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { loadHints } from './content/hints.ts';
import type { HintDef, HintsDef } from './content/hints.ts';
import { createHintState, stepHints } from './hints.ts';
import type { HintInput, HintState } from './hints.ts';
import type { MonsterState, World } from './world/types.ts';

const IDLE: HintInput = { enabled: true, events: [], open: new Set() };

interface Lesson {
  readonly world: World;
  readonly foe: MonsterState;
  readonly state: HintState;
  readonly step: () => string | null;
}

function lesson(): Lesson {
  const world: World = worldIn(loadContent(), 'hall_of_time', 1);
  const defs: HintsDef = loadHints(world.content);
  const foe: MonsterState = must(world.monsters[0], 'a Hall monster');
  world.monsters = [foe];
  foe.aggro = false;
  foe.pos = { x: world.player.pos.x + 3, z: world.player.pos.z };
  world.player.learned.push('dodge_roll');
  world.player.bar[5] = 'dodge_roll';
  const state: HintState = createHintState(defs.hints.map((hint: HintDef): string => hint.id).filter((id: string): boolean => id !== 'roll'));
  return {
    world,
    foe,
    state,
    step: (): string | null => {
      stepHints(defs, world, state, IDLE);
      return state.active;
    },
  };
}

void test('the roll is not taught in an empty room or beside an enemy that has not noticed the hero', (): void => {
  const { world, foe, step } = lesson();
  assert.equal(step(), null);
  foe.aggro = true;
  foe.pos = { x: world.player.pos.x + 40, z: world.player.pos.z };
  assert.equal(step(), null);
});

void test('a roll that found no place on the bar is not taught until it has one', (): void => {
  const { world, foe, step } = lesson();
  foe.aggro = true;
  world.player.bar[5] = 'cleave';
  assert.equal(step(), null);
  world.player.bar[5] = 'dodge_roll';
  assert.equal(step(), 'roll');
});

void test('the roll is taught while an enemy is after the hero, and comes back in the next fight until the hero rolls', (): void => {
  const { foe, state, step } = lesson();
  foe.aggro = true;
  assert.equal(step(), 'roll');
  foe.alive = false;
  assert.equal(step(), null);
  assert.ok(!state.seen.has('roll'));
  foe.alive = true;
  assert.equal(step(), 'roll');
});
