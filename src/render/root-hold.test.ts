import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color, Mesh, Scene, ShaderMaterial } from 'three';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import { applyHit, offenceOf } from '../../sim/world/combat.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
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
  readonly strike: () => void;
  readonly step: (seconds: number) => void;
}

function heldHero(): Held {
  const world: World = arena(4);
  const shambler: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z + 1.4 });
  shambler.alive = false;
  const scene: Scene = new Scene();
  const holds: RootHolds = createRootHolds(scene);
  return {
    world,
    scene,
    holds,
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

function strengthOf(object: Object3D | undefined): number {
  assert.ok(object instanceof Mesh && object.material instanceof ShaderMaterial);
  return Number(object.material.uniforms['uStrength']?.value);
}

void test('the grip closes fast, stays tight while the hero is held, then springs open and fades', (): void => {
  assert.equal(holdPose(0, 0).reach, 1);
  assert.equal(holdPose(0, 0).strength, 0);
  assert.ok(Math.abs(holdPose(ROOT_HOLD.close, 0).reach - ROOT_HOLD.grip) < 1e-9);
  assert.ok(Math.abs(holdPose(LONG, 0).reach - ROOT_HOLD.grip) < 1e-9);
  assert.equal(holdPose(LONG, 0).strength, 1);
  assert.equal(holdPose(LONG, ROOT_HOLD.open).reach, 1);
  assert.equal(holdPose(LONG, ROOT_HOLD.open).strength, 0);
});

void test('it is three arms with clear floor between them, never a ring', (): void => {
  const { arms, arc } = ROOT_HOLD.shape;
  assert.ok(arc < (Math.PI * 2) / arms);
});

void test('a grab puts one grip around the hero that follows them and goes when they are free', (): void => {
  const { world, scene, strike, step } = heldHero();
  strike();
  step(ROOT_HOLD.close);
  assert.equal(scene.children.length, 2);
  assert.ok(strengthOf(scene.children[0]) > 0.5);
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
  assert.equal(scene.children.length, 2);
  holds.clear();
  assert.equal(scene.children.length, 0);
});
