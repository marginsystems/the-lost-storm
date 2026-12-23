import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { MonsterDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { BodyBuild } from './body-build.ts';
import { BODY_BUILD, bodyBuild, lookOf, PLAIN_BUILD, shapeBody, tintedBy, varies } from './body-build.ts';

const PACK: readonly BodyBuild[] = Array.from({ length: 12 }, (_: unknown, count: number): BodyBuild => bodyBuild(count));

void test('no two neighbours in a pack share a size, a look or a point in their idle', (): void => {
  for (const [count, build] of PACK.entries()) {
    const next: BodyBuild | undefined = PACK[count + 1];
    if (next === undefined) continue;
    assert.ok(Math.abs(build.size - next.size) > BODY_BUILD.size * 0.5);
    assert.notEqual(build.look, next.look);
    const apart: number = Math.abs(build.stand - next.stand);
    assert.ok(Math.min(apart, 1 - apart) > 0.2);
  }
  assert.equal(new Set(PACK.map((build: BodyBuild): number => build.size)).size, PACK.length);
});

void test('every build stays close to the size the fight is judged at', (): void => {
  for (const build of PACK) {
    assert.ok(Math.abs(build.size - 1) <= BODY_BUILD.size);
    assert.ok(Math.abs(build.arms - 1) <= BODY_BUILD.arms);
    assert.ok(build.stand >= 0 && build.stand < 1);
  }
});

void test('a bigger chest keeps the head the size the build asks for', (): void => {
  const upperChest: Bone = new Bone();
  const head: Bone = new Bone();
  const arm: Bone = new Bone();
  upperChest.add(head, arm);
  shapeBody({ upperChest, head, arms: [arm] }, { ...PLAIN_BUILD, chest: 1.06, head: 0.95, arms: 1.04 });
  assert.ok(Math.abs(upperChest.scale.y * head.scale.y - 0.95) < 1e-9);
  assert.equal(arm.scale.x, 1.04);
  shapeBody({ upperChest: undefined, head: undefined, arms: [] }, PLAIN_BUILD);
});

void test('a body with no chest joint still gets the head its build asks for', (): void => {
  const head: Bone = new Bone();
  shapeBody({ upperChest: undefined, head, arms: [] }, { ...PLAIN_BUILD, chest: 1.06, head: 1.04 });
  assert.ok(Math.abs(head.scale.y - 1.04) < 1e-9);
});

void test('a build is laid over the joint sizes the rig came with', (): void => {
  const upperChest: Bone = new Bone();
  const head: Bone = new Bone();
  const arm: Bone = new Bone();
  upperChest.scale.set(1.2, 1, 1.1);
  head.scale.setScalar(0.8);
  arm.scale.set(1, 1.5, 1);
  shapeBody({ upperChest, head, arms: [arm] }, { ...PLAIN_BUILD, chest: 1.05, head: 1.05, arms: 0.95 });
  assert.ok(Math.abs(upperChest.scale.x - 1.2 * 1.05) < 1e-9);
  assert.ok(Math.abs(upperChest.scale.y - 1.05) < 1e-9);
  assert.ok(Math.abs(head.scale.x - 0.8) < 1e-9);
  assert.ok(Math.abs(arm.scale.y - 1.5 * 0.95) < 1e-9);
});

void test('a boss is always drawn as it was made and the plain look leaves a tint alone', (): void => {
  const content = loadContent();
  const boss: MonsterDef = must([...content.monsters.values()].find((def: MonsterDef): boolean => def.boss !== null), 'boss');
  assert.equal(varies(boss), false);
  assert.equal(varies(must(content.monsters.get('unfinished_taker'), 'taker')), true);
  assert.equal(tintedBy('#e6d8c8', lookOf(PLAIN_BUILD)), '#e6d8c8');
  assert.notEqual(tintedBy('#e6d8c8', lookOf(bodyBuild(1))), '#e6d8c8');
});
