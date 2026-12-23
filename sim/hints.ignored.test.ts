import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { loadHints } from './content/hints.ts';
import type { HintDef, HintsDef } from './content/hints.ts';
import type { Content } from './content/types.ts';
import { createHintState, HINTS, stepHints } from './hints.ts';
import type { HintInput, HintState } from './hints.ts';
import type { MonsterState, World } from './world/types.ts';

const IDLE: HintInput = { enabled: true, events: [], open: new Set() };
const LONG_WAIT: number = HINTS.maxShowSeconds * 40;
const FAR: number = 400;
const content: Content = loadContent();
const defs: HintsDef = loadHints(content);

interface Watch {
  readonly world: World;
  readonly state: HintState;
  readonly foe: MonsterState;
  readonly step: () => string | null;
  readonly wait: (seconds: number) => string | null;
}

function watch(...untaught: readonly string[]): Watch {
  const world: World = worldIn(content, 'hall_of_time', 1);
  const foe: MonsterState = must(world.monsters[0], 'a Hall monster');
  world.monsters = [foe];
  world.player.skillPoints = 0;
  foe.aggro = false;
  foe.pos = { x: world.player.pos.x + FAR, z: world.player.pos.z };
  const state: HintState = createHintState(defs.hints.map((hint: HintDef): string => hint.id).filter((id: string): boolean => !untaught.includes(id)));
  const step = (): string | null => {
    stepHints(defs, world, state, IDLE);
    return state.active;
  };
  return {
    world,
    state,
    foe,
    step,
    wait: (seconds: number): string | null => {
      world.time += seconds;
      return step();
    },
  };
}

function walk(world: World): void {
  world.player.pos = { x: world.player.pos.x + 5, z: world.player.pos.z };
}

void test('the walk hint stays however long the hero stands still, turns calm, and only walking marks it as seen', (): void => {
  const { world, state, step, wait } = watch('move');
  assert.equal(step(), 'move');
  assert.equal(wait(HINTS.maxShowSeconds / 2), 'move');
  assert.equal(state.calm, false);
  assert.equal(wait(HINTS.maxShowSeconds), 'move');
  assert.equal(state.calm, true);
  assert.equal(wait(LONG_WAIT), 'move');
  assert.ok(!state.seen.has('move'));
  walk(world);
  assert.equal(step(), null);
  assert.ok(state.seen.has('move'));
  assert.equal(state.calm, false);
});

void test('the walk hint lets the attack hint in after a while and comes back while the hero has still not walked', (): void => {
  const { world, state, foe, step, wait } = watch('move', 'attack');
  assert.equal(step(), 'move');
  foe.pos = { x: world.player.pos.x + 3, z: world.player.pos.z };
  assert.equal(step(), 'move');
  assert.equal(wait(HINTS.maxShowSeconds), null);
  assert.equal(step(), 'attack');
  assert.equal(wait(LONG_WAIT), 'attack');
  assert.ok(!state.seen.has('attack'));
  foe.pos = { x: world.player.pos.x + FAR, z: world.player.pos.z };
  assert.equal(step(), null);
  assert.equal(step(), 'move');
  assert.equal(state.calm, false);
});

void test('walking while another hint is up counts, so the walk hint does not come back to a hero who has walked', (): void => {
  const { world, state, foe, step, wait } = watch('move', 'attack');
  assert.equal(step(), 'move');
  foe.pos = { x: world.player.pos.x + 3, z: world.player.pos.z };
  assert.equal(wait(HINTS.maxShowSeconds), null);
  assert.equal(step(), 'attack');
  walk(world);
  assert.equal(step(), 'attack');
  assert.ok(state.seen.has('move'));
  foe.pos = { x: world.player.pos.x + FAR, z: world.player.pos.z };
  assert.equal(step(), null);
  assert.equal(step(), null);
});

void test('an ignored roll or drink hint steps aside, stays away while the danger lasts, and comes back with the next one', (): void => {
  const roll: Watch = watch('roll');
  roll.world.player.learned.push('dodge_roll');
  roll.world.player.bar[5] = 'dodge_roll';
  roll.foe.aggro = true;
  roll.foe.pos = { x: roll.world.player.pos.x + 3, z: roll.world.player.pos.z };
  assert.equal(roll.step(), 'roll');
  assert.equal(roll.wait(HINTS.maxShowSeconds), null);
  assert.equal(roll.wait(LONG_WAIT), null);
  roll.foe.aggro = false;
  assert.equal(roll.step(), null);
  roll.foe.aggro = true;
  assert.equal(roll.step(), 'roll');
  assert.ok(!roll.state.seen.has('roll'));

  const drink: Watch = watch('low_life');
  const full: number = drink.world.player.life;
  drink.world.player.life = full * 0.3;
  assert.equal(drink.step(), 'low_life');
  assert.equal(drink.wait(HINTS.maxShowSeconds), null);
  assert.equal(drink.wait(LONG_WAIT), null);
  drink.world.player.life = full;
  assert.equal(drink.step(), null);
  drink.world.player.life = full * 0.3;
  assert.equal(drink.step(), 'low_life');
  assert.ok(!drink.state.seen.has('low_life'));
});

void test('every hint for something the player must do to get on outlasts the clock', (): void => {
  const needed: readonly string[] = ['move', 'talk', 'attack', 'moment_chest', 'roll', 'low_life'];
  for (const id of needed) {
    const hint: HintDef = must(defs.hints.find((entry: HintDef): boolean => entry.id === id), id);
    assert.notEqual(hint.whenIgnored, 'passes', id);
  }
});
