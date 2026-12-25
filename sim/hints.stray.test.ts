import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, run, standAt } from '../test/moment-support.ts';
import { must, worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { loadHints } from './content/hints.ts';
import type { HintDef, HintsDef } from './content/hints.ts';
import type { Content } from './content/types.ts';
import { createHintState, stepHints } from './hints.ts';
import type { HintChange, HintInput, HintState } from './hints.ts';
import { forceStrike, MOMENTS } from './world/moments.ts';
import type { MomentState, World, WorldEvent } from './world/types.ts';

const CONTENT: Content = loadContent();
const DEFS: HintsDef = loadHints(CONTENT);
const RETURN: string = 'moment_return';
const LOW: number = 0.2;

interface Lesson {
  readonly world: World;
  readonly moment: MomentState;
  readonly state: HintState;
  readonly shown: string[];
}

function begin(open: readonly string[]): Lesson {
  const world: World = worldIn(CONTENT, 'hall_of_time', 4);
  world.monsters = [];
  world.player.invulnerable = 1e9;
  const moment: MomentState = must(forceStrike(world, { x: 38, z: 30 }, 'first_fire'), 'the first fight');
  run(world, CONTENT.moments.telegraph + DT);
  standAt(world, { x: 41, z: 30 });
  run(world, DT * 2);
  assert.equal(moment.phase, 'awake');
  const state: HintState = createHintState(DEFS.hints.filter((hint: HintDef): boolean => !open.includes(hint.id)).map((hint: HintDef): string => hint.id));
  return { world, moment, state, shown: [] };
}

function look(lesson: Lesson, seconds: number): void {
  for (let left: number = seconds; left > 0; left -= DT) {
    const events: readonly WorldEvent[] = run(lesson.world, DT);
    const input: HintInput = { events, open: new Set(), enabled: true };
    for (const change of stepHints(DEFS, lesson.world, lesson.state, input)) note(lesson, change);
  }
}

function note(lesson: Lesson, change: HintChange): void {
  if (change.type === 'show') lesson.shown.push(change.hint.id);
}

function step(lesson: Lesson, share: number): void {
  standAt(lesson.world, { x: lesson.moment.pos.x + lesson.moment.def.radius * share, z: lesson.moment.pos.z });
}

void test('a hero who steps out of the first fight is called back, every time, and the line goes once he is in', (): void => {
  const lesson: Lesson = begin([RETURN]);
  look(lesson, 0.5);
  assert.deepEqual(lesson.shown, []);
  step(lesson, 1.4);
  look(lesson, 0.5);
  assert.equal(lesson.state.active, RETURN);
  step(lesson, 0.5);
  look(lesson, 0.5);
  assert.equal(lesson.state.active, null);
  step(lesson, 1.4);
  look(lesson, 0.5);
  assert.deepEqual(lesson.shown, [RETURN, RETURN]);
});

void test('the call back takes the place of the lesson on screen, which comes back later', (): void => {
  const lesson: Lesson = begin([RETURN, 'attack']);
  look(lesson, 0.5);
  assert.equal(lesson.state.active, 'attack');
  step(lesson, 1.4);
  look(lesson, 0.5);
  assert.equal(lesson.state.active, RETURN);
  step(lesson, 0.5);
  look(lesson, 0.5);
  assert.equal(lesson.state.active, 'attack');
});

void test('a hero low on life is told to drink before he is called back', (): void => {
  const lesson: Lesson = begin([RETURN, 'low_life']);
  lesson.world.player.life = lesson.world.player.stats.maxLife * LOW;
  step(lesson, 1.4);
  look(lesson, 0.2);
  assert.equal(lesson.state.active, 'low_life');
});

void test('a first skill point waits its turn while the hero is called back, and the two lines never trade places', (): void => {
  const lesson: Lesson = begin([RETURN, 'skill_point']);
  lesson.world.player.level = 1;
  lesson.world.player.skillPoints = 1;
  step(lesson, 1.4);
  look(lesson, 1);
  assert.deepEqual(lesson.shown, [RETURN]);
});

void test('the call back stays until the fight ends, however long the hero waits outside', (): void => {
  const lesson: Lesson = begin([RETURN, 'attack']);
  step(lesson, 1.4);
  look(lesson, MOMENTS.strayLimit - 0.2);
  assert.deepEqual(lesson.shown, [RETURN]);
  assert.equal(lesson.state.active, RETURN);
  look(lesson, 1);
  assert.equal(lesson.state.active === RETURN, false);
});

void test('the call back gives way the moment the hero runs low on life', (): void => {
  const lesson: Lesson = begin([RETURN, 'low_life', 'attack']);
  step(lesson, 1.4);
  look(lesson, 0.5);
  assert.equal(lesson.state.active, RETURN);
  lesson.world.player.life = lesson.world.player.stats.maxLife * LOW;
  look(lesson, 0.2);
  assert.equal(lesson.state.active, 'low_life');
});
