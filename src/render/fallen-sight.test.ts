import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, arena, place } from '../../test/arena-support.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { FallenSight } from './fallen-sight.ts';
import { createFallenSight, FALLEN_SIGHT, standsBefore } from './fallen-sight.ts';
import { createMonsterTints, type MonsterTints } from './monster-tints.ts';

const STEP: number = 1 / 60;
const NEAR = { ahead: 0.9, tall: 2.6, wide: 0.6, away: 6, seconds: 1 } as const;

interface Stage {
  readonly world: World;
  readonly monster: MonsterState;
}

function fallenBefore(ahead: number): Stage {
  const world: World = arena(3);
  const monster: MonsterState = place(world, 'mended', ARENA_CENTRE);
  world.player.pos.x = monster.pos.x - ahead;
  world.player.pos.z = monster.pos.z - ahead;
  world.player.alive = false;
  return { world, monster };
}

function shownAfter(sight: FallenSight, { world, monster }: Stage, seconds: number): number[] {
  const shown: number[] = [];
  for (let time: number = 0; time < seconds; time += STEP) shown.push(sight.shown(world, monster, NEAR.tall, STEP) ?? 1);
  return shown;
}

void test('only a body between the camera and the fallen hero is in the way', (): void => {
  const hero = { x: 0, z: 0 };
  assert.ok(standsBefore(hero, { x: NEAR.ahead, z: NEAR.ahead }, NEAR.wide, NEAR.tall));
  assert.ok(!standsBefore(hero, { x: -NEAR.ahead, z: -NEAR.ahead }, NEAR.wide, NEAR.tall), 'behind the hero');
  assert.ok(!standsBefore(hero, { x: NEAR.away, z: NEAR.away }, NEAR.wide, NEAR.tall), 'far below on the screen');
  assert.ok(!standsBefore(hero, { x: NEAR.away, z: -NEAR.away }, NEAR.wide, NEAR.tall), 'to the side');
});

void test('a body over a fallen hero turns see-through without a jump, and comes back when the hero stands up', (): void => {
  const stage: Stage = fallenBefore(NEAR.ahead);
  const sight: FallenSight = createFallenSight();
  const out: number[] = shownAfter(sight, stage, NEAR.seconds);
  let before: number = 1;
  for (const shown of out) {
    assert.ok(Math.abs(shown - before) < 0.25, `${before} to ${shown}`);
    before = shown;
  }
  assert.ok(Math.abs(before - FALLEN_SIGHT.left) < 0.02, `${before}`);
  stage.world.player.alive = true;
  const back: number[] = shownAfter(sight, stage, NEAR.seconds);
  assert.equal(back[back.length - 1], 1);
  assert.equal(sight.shown(stage.world, stage.monster, NEAR.tall, STEP), null);
});

void test('a body beside the fallen hero, or any body while the hero lives, is left alone', (): void => {
  const aside: Stage = fallenBefore(-NEAR.ahead);
  assert.equal(createFallenSight().shown(aside.world, aside.monster, NEAR.tall, STEP), null);
  const living: Stage = fallenBefore(NEAR.ahead);
  living.world.player.alive = true;
  assert.equal(createFallenSight().shown(living.world, living.monster, NEAR.tall, STEP), null);
});

void test('the fade reaches the body that is drawn', (): void => {
  const { world, monster } = fallenBefore(NEAR.ahead);
  const tints: MonsterTints = createMonsterTints();
  const fades: number[] = [];
  const rig = { setShade: (): void => {}, setFade: (amount: number): void => void fades.push(amount) };
  for (let time: number = 0; time < NEAR.seconds; time += STEP) tints.shade(world, monster, rig, STEP, NEAR.tall);
  assert.ok(Math.abs((fades[fades.length - 1] ?? 1) - FALLEN_SIGHT.left) < 0.02);
});
