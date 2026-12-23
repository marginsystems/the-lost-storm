import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ProjectileDelivery, SkillDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { createWorld } from '../../sim/world/create.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import type { ShotLanding } from './shot-dust.ts';
import type { TornPose, TornStones } from './torn-stones.ts';
import { createTornStones, tornPose, tornVolley, volleyAims } from './torn-stones.ts';

const CONTENT: Content = loadContent();
const STEP: number = 1 / 60;
const HEIGHT: number = 1.25;
const LONGEST: number = 240;

interface Yard {
  readonly world: World;
  readonly thrower: MonsterState;
  readonly scene: Scene;
  readonly stones: TornStones;
  readonly landings: ShotLanding[];
}

function yard(monster: string): Yard {
  const world: World = createWorld(CONTENT, { seed: 1, save: null });
  world.monsters = [];
  world.player.maxLife = 9999;
  world.player.life = 9999;
  stepWorld(world, [{ type: 'spawn', monster, count: 1 }], STEP);
  const thrower: MonsterState = must(world.monsters[0], 'thrower');
  thrower.pos = { x: world.player.pos.x + 4, z: world.player.pos.z };
  thrower.spawnTime = 0;
  thrower.restTime = 0;
  thrower.aggro = true;
  thrower.foeId = world.player.id;
  const scene: Scene = new Scene();
  const landings: ShotLanding[] = [];
  const stones: TornStones = createTornStones({
    scene,
    height: HEIGHT,
    sizeOf: (): number => 1,
    colorOf: (hex: string): Color => new Color(hex),
    landed: (shot: ShotLanding): void => void landings.push(shot),
    still: (): boolean => true,
  });
  return { world, thrower, scene, stones, landings };
}

function runUntil({ world, stones }: Yard, done: () => boolean): void {
  for (let step: number = 0; step < LONGEST && !done(); step += 1) {
    stepWorld(world, [], STEP);
    stones.update(STEP, world);
  }
  assert.ok(done(), 'it never came to that');
}

function skillOf(id: string): SkillDef {
  return must(CONTENT.skills.get(id), id);
}

void test('stones and bones are torn from the floor, a bolt or a ball of fire is not', (): void => {
  for (const id of ['thrower_stone', 'split_stones', 'first_stone', 'colossus_stone', 'bone_toss']) assert.notEqual(tornVolley(skillOf(id)), null, id);
  for (const id of ['quarrel', 'needle_fan', 'brute_haymaker']) assert.equal(tornVolley(skillOf(id)), null, id);
});

void test('a stone starts inside the floor and waits where the shot will leave, without a jump on the way', (): void => {
  const first: TornPose = tornPose(0, HEIGHT, 0.4, 0);
  const last: TornPose = tornPose(1, HEIGHT, 0.4, 0);
  assert.ok(first.up <= -0.4);
  assert.ok(Math.abs(last.up - HEIGHT) < 1e-9);
  assert.ok(Math.abs(last.ahead - SKILLS.projectileOrigin) < 1e-9);
  assert.ok(Math.abs(last.turn) < 1e-9);
  let before: TornPose = first;
  for (let share: number = 0; share <= 1; share += 0.02) {
    const now: TornPose = tornPose(share, HEIGHT, 0.4, 0);
    assert.ok(Math.abs(now.up - before.up) < 0.09, `${share}`);
    before = now;
  }
});

void test('the stones a thrower lifts are where the shots leave, and are gone when the shots fly', (): void => {
  const at: Yard = yard('split_thrower');
  const { world, thrower, scene, stones } = at;
  runUntil(at, (): boolean => stones.held > 0 && (thrower.action?.timeLeft ?? 1) < STEP * 1.5);
  const held: readonly { readonly x: number; readonly y: number; readonly z: number }[] = scene.children.map(({ position }): { x: number; y: number; z: number } => ({ x: position.x, y: position.y, z: position.z }));
  assert.equal(held.length, 2);
  assert.ok(held.every(({ y }): boolean => Math.abs(y - HEIGHT) < 0.05));
  runUntil(at, (): boolean => world.projectiles.length > 0);
  assert.equal(scene.children.length, 0);
  for (const { pos } of world.projectiles) assert.ok(held.some(({ x, z }): boolean => Math.hypot(pos.x - x, pos.z - z) < 0.3));
});

void test('a thrower who loses the throw drops the stones, and they break on the floor', (): void => {
  const at: Yard = yard('split_thrower');
  const { thrower, scene, stones, landings } = at;
  runUntil(at, (): boolean => stones.held > 0 && (thrower.action?.elapsed ?? 0) > 0.6);
  const torn: number = landings.length;
  assert.equal(torn, 2);
  thrower.action = null;
  thrower.restTime = 9;
  runUntil(at, (): boolean => stones.falling > 0);
  runUntil(at, (): boolean => stones.falling === 0);
  assert.equal(landings.length, torn + 2);
  assert.equal(scene.children.length, 0);
});

void test('a volley is aimed like the shots the game sends', (): void => {
  const { delivery }: SkillDef = skillOf('split_stones');
  assert.ok(delivery.type === 'projectile');
  const { count }: ProjectileDelivery = delivery;
  const aims: readonly ReadonlyVec2[] = volleyAims(delivery, { x: 0, z: 1 });
  assert.equal(aims.length, count);
  assert.ok(Math.abs(aims.reduce((sum: number, { x }): number => sum + x, 0)) < 1e-9);
});
