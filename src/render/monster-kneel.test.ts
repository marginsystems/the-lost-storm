import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { createKneelers, KNEEL, type Kneelers } from './monster-kneel.ts';
import type { WakePose } from './wake-pose.ts';

const DT: number = 1 / 60;
const AWAY: number = 23;

function waiting(count: number = 1): { readonly world: World; readonly pack: MonsterState[]; readonly kneelers: Kneelers } {
  const world: World = shapeArena([]);
  const pack: MonsterState[] = Array.from({ length: count }, (_: unknown, index: number): MonsterState => ({ ...dummy(world, offset(0, index)), packId: 7, spawnTime: 0 }));
  world.monsters.splice(0, world.monsters.length, ...pack);
  return { world, pack, kneelers: createKneelers() };
}

function standAt(world: World, monster: MonsterState, gap: number): void {
  world.player.pos = { x: monster.pos.x + gap, z: monster.pos.z };
}

function secondsToStand(world: World, monster: MonsterState, kneelers: Kneelers): number {
  let passed: number = 0;
  while (kneelers.poseOf(world, monster, DT) !== null && passed < 10) passed += DT;
  return passed;
}

void test('an enemy kneels with its head bowed until the hero comes near, then stands before it can wake', (): void => {
  const { world, pack, kneelers } = waiting();
  const enemy: MonsterState = must(pack[0], 'enemy');
  standAt(world, enemy, enemy.def.aggroRadius + KNEEL.sense + KNEEL.uneven + 1);
  for (let frame: number = 0; frame < 200; frame += 1) assert.equal(must(kneelers.poseOf(world, enemy, DT), 'pose').share, 0);
  const bowed: WakePose = must(kneelers.poseOf(world, enemy, DT), 'pose');
  assert.ok(bowed.dip > 0.3);
  assert.equal(bowed.kneeling, true);
  standAt(world, enemy, enemy.def.aggroRadius + 1);
  const rising: WakePose = must(kneelers.poseOf(world, enemy, DT), 'pose');
  assert.ok(rising.share > 0 && rising.dip < bowed.dip);
  const took: number = secondsToStand(world, enemy, kneelers);
  assert.ok(Math.abs(took - KNEEL.span) < 0.1);
});

void test('an enemy that wakes on its knees is up in a moment and never kneels again', (): void => {
  const { world, pack, kneelers } = waiting();
  const enemy: MonsterState = must(pack[0], 'enemy');
  standAt(world, enemy, AWAY);
  assert.notEqual(kneelers.poseOf(world, enemy, DT), null);
  enemy.aggro = true;
  assert.ok(secondsToStand(world, enemy, kneelers) <= KNEEL.hurried + DT);
  enemy.aggro = false;
  assert.equal(kneelers.poseOf(world, enemy, DT), null);
});

void test('the biggest body of a tight pack stands watch, so its knee never goes through a smaller one', (): void => {
  for (const [gap, down] of [[1.2, false], [2.4, true]] as const) {
    const { world, pack, kneelers } = waiting(2);
    const small: MonsterState = must(pack[0], 'small');
    const big: MonsterState = { ...must(pack[1], 'big'), radius: small.radius * 1.3, pos: { x: small.pos.x, z: small.pos.z + gap } };
    world.monsters.splice(1, 1, big);
    standAt(world, small, AWAY);
    assert.notEqual(kneelers.poseOf(world, small, DT), null);
    assert.equal(kneelers.poseOf(world, big, DT) !== null, down, `${gap} m apart`);
  }
});

void test('a hit, a swing or a death ends the kneel on that frame', (): void => {
  for (const disturb of [
    (enemy: MonsterState): void => void (enemy.life -= 1),
    (enemy: MonsterState): void => void (enemy.alive = false),
    (enemy: MonsterState): void => void (enemy.held = true),
  ]) {
    const { world, pack, kneelers } = waiting();
    const enemy: MonsterState = must(pack[0], 'enemy');
    standAt(world, enemy, AWAY);
    assert.notEqual(kneelers.poseOf(world, enemy, DT), null);
    disturb(enemy);
    assert.equal(kneelers.poseOf(world, enemy, DT), null);
  }
});

void test('one of every three in a pack keeps watch on its feet and the others do not breathe in step', (): void => {
  const { world, pack, kneelers } = waiting(3);
  standAt(world, must(pack[0], 'first'), AWAY - 3);
  const poses: (WakePose | null)[] = pack.map((enemy: MonsterState): WakePose | null => kneelers.poseOf(world, enemy, DT));
  assert.equal(poses.filter((pose: WakePose | null): boolean => pose === null).length, 1);
  assert.equal(poses[2], null);
  assert.notEqual(must(poses[0] ?? null, 'first pose').breath, must(poses[1] ?? null, 'second pose').breath);
});

void test('an enemy is on its knees from the first frame it is drawn, however far away, so it never drops to them in view', (): void => {
  const { world, pack, kneelers } = waiting();
  const enemy: MonsterState = must(pack[0], 'enemy');
  for (let gap: number = 60; gap > AWAY; gap -= 1) {
    standAt(world, enemy, gap);
    assert.equal(must(kneelers.poseOf(world, enemy, DT), `pose at ${gap} m`).share, 0);
  }
});

void test('an enemy already awake or on patrol is left on its feet', (): void => {
  const { world, pack, kneelers } = waiting();
  const enemy: MonsterState = must(pack[0], 'enemy');
  standAt(world, enemy, AWAY);
  assert.notEqual(kneelers.poseOf(world, enemy, DT), null);
  const awake: MonsterState = { ...enemy, aggro: true };
  const walking: MonsterState = { ...enemy, patrol: { end: offset(3, 3), outward: true } };
  assert.equal(kneelers.poseOf(world, awake, DT), null);
  assert.equal(kneelers.poseOf(world, walking, DT), null);
});
