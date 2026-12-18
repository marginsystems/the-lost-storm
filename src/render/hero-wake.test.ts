import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, InstancedMesh, ShaderMaterial, Vector2 } from 'three';
import type { World } from '../../sim/world/types.ts';
import { offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { createHeroWake, type HeroWake } from './hero-wake.ts';

function cast(skill: string): World {
  const world: World = shapeArena([skill]);
  run(world, 0.8, [{ type: 'skill', slot: 0, aim: offset(1, 0), targetId: null }]);
  return world;
}

void test('Millwheel and ordinary movement have no wake, and a level up leaves no residual mist', (): void => {
  const world: World = cast('cleave_millwheel');
  const parent: Group = new Group();
  const wake: HeroWake = createHeroWake(parent);
  const mesh = must(parent.children[0], 'wake');
  wake.update(0.02, world);
  assert.equal(mesh.visible, false);
  wake.ascend();
  wake.update(0.35, world);
  assert.equal(mesh.visible, true);
  wake.update(3, world);
  assert.equal(mesh.visible, false);
  world.player.pos.x += 1;
  wake.update(0.02, world);
  assert.equal(mesh.visible, false);
});

void test('Held Breath alone trails mist without gold, resets on teleport and stops on removal or death', (): void => {
  const world: World = cast('held_breath');
  const parent: Group = new Group();
  const wake: HeroWake = createHeroWake(parent);
  const mesh = parent.children[0];
  assert.ok(mesh instanceof InstancedMesh && mesh.material instanceof ShaderMaterial);
  const trail: unknown = mesh.material.uniforms['trail']?.value;
  assert.ok(trail instanceof Vector2);
  wake.update(0.02, world);
  assert.equal(mesh.material.uniforms['pulse']?.value, 0);
  world.player.pos.x += 1;
  wake.update(0.02, world);
  assert.ok(trail.x < 0);
  assert.equal(mesh.position.x, world.player.pos.x);
  world.player.pos.z += 30;
  wake.update(0.02, world);
  assert.equal(trail.length(), 0);
  const area = must(world.areas.pop(), 'held breath');
  wake.update(0.02, world);
  assert.equal(mesh.visible, false);
  world.areas.push(area);
  wake.update(0.02, world);
  assert.equal(mesh.visible, true);
  world.player.alive = false;
  wake.update(0.02, world);
  assert.equal(mesh.visible, false);
});
