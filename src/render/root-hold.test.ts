import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene } from 'three';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { applyHit, offenceOf } from '../../sim/world/combat.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { Mote } from './hit-matter.ts';
import { clawGeometry } from './root-claws.ts';
import type { RootHolds } from './root-hold.ts';
import { createRootHolds, holdPose, ROOT_HOLD } from './root-hold.ts';

const DT: number = 1 / 60;
const AMBER: Color = new Color('#d08a5a');
const LONG: number = 0.5;
const grab: SkillDef = must(ARENA_CONTENT.skills.get('test_grab'), 'grab');

interface Held {
  readonly world: World;
  readonly scene: Scene;
  readonly holds: RootHolds;
  readonly chips: () => boolean;
  readonly strike: () => void;
  readonly step: (seconds: number) => void;
}

function heldHero(): Held {
  const world: World = arena(4);
  const shambler: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z + 1.4 });
  shambler.alive = false;
  const scene: Scene = new Scene();
  let thrown: number = 0;
  const holds: RootHolds = createRootHolds(scene, (_x: number, _z: number, motes: readonly Mote[]): void => void (thrown += motes.length), (): number => 1);
  return {
    world,
    scene,
    holds,
    chips: (): boolean => thrown > 0,
    strike: (): void => {
      applyHit(world, offenceOf(shambler), world.player, grab, { x: 0, z: -1 });
      holds.seize(world.player.id, AMBER);
    },
    step: (seconds: number): void => {
      for (let frame: number = 0; frame < Math.round(seconds / DT); frame += 1) {
        stepWorld(world, [], DT);
        holds.update(DT, world);
      }
    },
  };
}

void test('the claws break out fast, stay shut while the hero is held, then spring open and sink away', (): void => {
  assert.equal(holdPose(0, 0).rise, 0);
  assert.equal(holdPose(0, 0).width, ROOT_HOLD.wide);
  assert.ok(Math.abs(holdPose(ROOT_HOLD.close, 0).rise - 1) < 1e-9);
  assert.ok(Math.abs(holdPose(LONG, 0).rise - 1) < 1e-9);
  assert.ok(Math.abs(holdPose(LONG, 0).width - 1) <= ROOT_HOLD.heave + 1e-9);
  assert.ok(holdPose(LONG, ROOT_HOLD.open / 2).rise < 1);
  assert.ok(Math.abs(holdPose(LONG, ROOT_HOLD.open).rise) < 1e-9);
  assert.ok(Math.abs(holdPose(LONG, ROOT_HOLD.open).width - ROOT_HOLD.wide) < 1e-9);
});

void test('the claws stand clear of the boots at the floor and hook in over them', (): void => {
  const at = clawGeometry().getAttribute('position');
  let lowest: number = Infinity;
  let highest: number = -Infinity;
  let nearestAbove: number = Infinity;
  let nearestFloor: number = Infinity;
  for (let index: number = 0; index < at.count; index += 1) {
    const out: number = Math.hypot(at.getX(index), at.getZ(index));
    lowest = Math.min(lowest, at.getY(index));
    highest = Math.max(highest, at.getY(index));
    if (at.getY(index) > 0.3) nearestAbove = Math.min(nearestAbove, out);
    if (at.getY(index) < 0.1) nearestFloor = Math.min(nearestFloor, out);
  }
  assert.ok(lowest < 0, 'the feet of the claws are in the ground');
  assert.ok(highest < ROOT_HOLD.under, 'they start hidden under it');
  assert.ok(nearestAbove < 0.2 && nearestFloor > 0.35, `${nearestAbove} ${nearestFloor}`);
});

void test('a grab puts one grip around the hero that follows them and goes when they are free', (): void => {
  const { world, scene, strike, step, chips } = heldHero();
  strike();
  step(ROOT_HOLD.close + DT);
  assert.equal(scene.children.length, 1);
  assert.ok(must(scene.children[0], 'claws').position.y > -0.05);
  assert.ok(chips(), 'the floor breaks where they come up');
  world.player.pos.x += 1.5;
  step(DT);
  for (const mesh of scene.children) {
    assert.equal(mesh.position.x, world.player.pos.x);
    assert.equal(mesh.position.z, world.player.pos.z);
  }
  step(world.player.root + ROOT_HOLD.open + DT * 2);
  assert.equal(scene.children.length, 0);
});

void test('a grab that does not hold, because the hero was held a moment ago, shows no grip', (): void => {
  const { world, scene, strike, step } = heldHero();
  strike();
  step(world.player.root + ROOT_HOLD.open + DT * 3);
  assert.equal(world.player.root, 0);
  assert.equal(scene.children.length, 0);
  strike();
  step(DT * 2);
  assert.equal(world.player.root, 0);
  assert.equal(scene.children.length, 0);
});

void test('clearing takes every grip away', (): void => {
  const { scene, holds, strike, step } = heldHero();
  strike();
  step(DT * 3);
  assert.equal(scene.children.length, 1);
  holds.clear();
  assert.equal(scene.children.length, 0);
});
