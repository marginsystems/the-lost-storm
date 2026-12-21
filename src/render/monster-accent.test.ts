import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import type { ActionState, MonsterState, World } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import type { AccentMonster, AccentMotion, AccentRig } from './monster-accent.ts';
import { accentAtRest, composeRim, createMonsterAccents, MONSTER_ACCENT, restingAccent, shownRim, shownSurge, stepAccent, windupShare } from './monster-accent.ts';

const STEP: number = 1 / 60;

function acting(phase: ActionState['phase'], timeLeft: number, windup: number = 1, recovery: number = 0.5): AccentMonster {
  return { alive: true, deadTime: 0, action: { skill: shapeSkill('test_heave'), phase, timeLeft, windup, recovery, direction: { x: 0, z: 1 }, target: null, travelSpeed: 0, travelLeft: 0, slot: null, elapsed: 0, goal: null, turned: 0, steeredAt: 0 } };
}

void test('the windup share rises from nothing to full as the blow nears, and lets go just after the release', (): void => {
  assert.equal(windupShare(acting('windup', 1)), 0);
  assert.equal(windupShare(acting('windup', 0)), 1);
  let last: number = -1;
  for (let left: number = 1; left >= 0; left -= 0.1) {
    const share: number = windupShare(acting('windup', left));
    assert.ok(share >= last);
    last = share;
  }
  assert.equal(windupShare(acting('recovery', 0.5)), 1);
  assert.equal(windupShare(acting('recovery', 0.5 - MONSTER_ACCENT.releaseHold)), 0);
  assert.equal(windupShare(acting('channel', 0.5)), 0);
  assert.equal(windupShare({ alive: true, deadTime: 0, action: null }), 0);
});

void test('an interrupted windup or a death eases the accent down instead of dropping it in one frame', (): void => {
  const motion: AccentMotion = restingAccent();
  for (let frame: number = 0; frame < 120; frame += 1) stepAccent(motion, acting('windup', 0), STEP);
  assert.ok(shownSurge(motion) > 1 + MONSTER_ACCENT.windupSurge * 0.9);
  const before: number = shownSurge(motion);
  const rimBefore: number = shownRim(motion);
  stepAccent(motion, { alive: false, deadTime: 0, action: null }, STEP);
  assert.ok(before - shownSurge(motion) < (before - 1) * 0.25);
  assert.ok(rimBefore - shownRim(motion) < rimBefore * 0.25);
  for (let frame: number = 0; frame < 300; frame += 1) stepAccent(motion, { alive: false, deadTime: frame * STEP, action: null }, STEP);
  assert.equal(shownSurge(motion), 0);
  for (let frame: number = 0; frame < 300; frame += 1) stepAccent(motion, { alive: true, deadTime: 0, action: null }, STEP);
  assert.ok(accentAtRest(motion));
});

void test('the windup rim adds the monster colour on top of its rank rim', (): void => {
  const into: Color = new Color();
  const rank: Color = new Color(0, 0, 1);
  composeRim(into, { color: rank, amount: 0.5 }, new Color(1, 0, 0), 0.25);
  assert.deepEqual([into.r, into.g, into.b], [0.25, 0, 0.5]);
  composeRim(into, null, new Color(1, 0, 0), 0);
  assert.deepEqual([into.r, into.g, into.b], [0, 0, 0]);
});

void test('an idle unranked monster never touches its rim, and a windup lights it and then hands it back at zero', (): void => {
  const world: World = shapeArena([]);
  const monster: MonsterState = dummy(world, offset(3, 0));
  const rims: number[] = [];
  const rig: AccentRig = {
    root: new Group(),
    setRankRim: (color: Color): void => {
      rims.push(color.r + color.g + color.b);
    },
  };
  const accents = createMonsterAccents();
  accents.show(monster, rig, null, STEP);
  assert.equal(rims.length, 0);
  monster.action = acting('windup', 0).action;
  for (let frame: number = 0; frame < 30; frame += 1) accents.show(monster, rig, null, STEP);
  assert.ok((rims.at(-1) ?? 0) > 0);
  monster.action = null;
  for (let frame: number = 0; frame < 120; frame += 1) accents.show(monster, rig, null, STEP);
  assert.equal(rims.at(-1), 0);
  const settled: number = rims.length;
  accents.show(monster, rig, null, STEP);
  assert.equal(rims.length, settled);
});
