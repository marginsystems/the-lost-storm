import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, Scene, ShaderMaterial } from 'three';
import { placeArea } from '../../sim/world/areas.ts';
import { offenceOf } from '../../sim/world/combat.ts';
import type { AreaState, World } from '../../sim/world/types.ts';
import { offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { CurtainFrame, FireCurtains } from './fire-curtain.ts';
import { createFireCurtains, CURTAIN, curtainFade, curtainFrame, curtainLevel, curtainOf } from './fire-curtain.ts';

function lay(world: World, skill: string): AreaState {
  return must(placeArea(world, offenceOf(world.player), shapeSkill(skill), offset(0, 0), { x: 1, z: 0 }), skill);
}

function sheetLevel(scene: Scene): number {
  const group: unknown = scene.children[0];
  assert.ok(group instanceof Group);
  const sheet: unknown = group.children[0];
  assert.ok(sheet instanceof Mesh && sheet.material instanceof ShaderMaterial);
  const level: unknown = sheet.material.uniforms['uLevel']?.value;
  assert.ok(typeof level === 'number');
  return level;
}

void test('a sheet starts a little behind its piece and runs a little past it, along the lane', (): void => {
  const frame: CurtainFrame = must(curtainFrame({ pos: { x: 2, z: 3 }, toward: { x: 0, z: 1 }, reach: 1.5 }), 'frame');
  assert.equal(frame.x, 2);
  assert.ok(Math.abs(frame.z - (3 - CURTAIN.overlap)) < 1e-9);
  assert.equal(frame.midZ, 3.75);
  assert.equal(frame.span, 1.5);
  assert.ok(Math.abs(frame.length - (1.5 + 2 * CURTAIN.overlap)) < 1e-9);
  const along: CurtainFrame = must(curtainFrame({ pos: { x: 0, z: 0 }, toward: { x: 1, z: 0 }, reach: 1 }), 'along x');
  assert.ok(Math.abs(along.angle) < 1e-9);
  assert.equal(curtainFrame({ pos: { x: 0, z: 0 }, toward: { x: 1, z: 0 }, reach: 0 }), null);
  assert.equal(curtainFrame({ pos: { x: 0, z: 0 }, toward: { x: 0, z: 0 }, reach: 1 }), null);
});

void test('a sheet turned to its lane runs its local length along the lane in the world', (): void => {
  const frame: CurtainFrame = must(curtainFrame({ pos: { x: 0, z: 0 }, toward: { x: 0.6, z: 0.8 }, reach: 2 }), 'frame');
  assert.ok(Math.abs(Math.cos(frame.angle) - 0.6) < 1e-9);
  assert.ok(Math.abs(-Math.sin(frame.angle) - 0.8) < 1e-9);
});

void test('only a blocking fire wall raises a curtain; burning ground and fire lines keep their own look', (): void => {
  const world: World = shapeArena([]);
  assert.notEqual(curtainOf(lay(world, 'firewall_segment')), null);
  assert.equal(curtainOf(lay(world, 'fire_slam_line')), null);
  assert.equal(curtainOf(lay(world, 'fire_burst')), null);
});

void test('the curtain rises quickly, holds, and dies away over its last moments', (): void => {
  assert.equal(curtainFade(0, 6), 0);
  assert.ok(curtainFade(CURTAIN.fadeIn / 2, 6) > 0 && curtainFade(CURTAIN.fadeIn / 2, 6) < 1);
  assert.equal(curtainFade(CURTAIN.fadeIn, 6), 1);
  assert.equal(curtainFade(3, CURTAIN.fadeOut), 1);
  assert.ok(curtainFade(3, CURTAIN.fadeOut / 2) > 0 && curtainFade(3, CURTAIN.fadeOut / 2) < 1);
  assert.equal(curtainFade(3, 0), 0);
  assert.ok(curtainLevel(1, 3, 1) > curtainLevel(1, 3, 0));
});

void test('a wall piece gets its sheets, which fade in, and they fade out and are freed once the piece is gone', (): void => {
  const world: World = shapeArena([]);
  const scene: Scene = new Scene();
  const curtains: FireCurtains = createFireCurtains(scene);
  const area: AreaState = lay(world, 'firewall_segment');
  lay(world, 'fire_slam_line');
  curtains.update(0.05, world);
  assert.equal(curtains.count(), 1);
  const group: unknown = scene.children[0];
  assert.ok(group instanceof Group);
  assert.equal(group.children.length, CURTAIN.leans.length);
  const early: number = sheetLevel(scene);
  curtains.update(0.5, world);
  assert.ok(sheetLevel(scene) > early);
  world.areas = world.areas.filter((held: AreaState): boolean => held.id !== area.id);
  curtains.update(CURTAIN.fadeOut / 2, world);
  assert.equal(curtains.count(), 1);
  assert.ok(sheetLevel(scene) > 0);
  curtains.update(CURTAIN.fadeOut, world);
  assert.equal(curtains.count(), 0);
  assert.equal(scene.children.length, 0);
});

void test('clearing drops every curtain', (): void => {
  const world: World = shapeArena([]);
  const scene: Scene = new Scene();
  const curtains: FireCurtains = createFireCurtains(scene);
  lay(world, 'firewall_segment');
  curtains.update(0.1, world);
  curtains.clear();
  assert.equal(curtains.count(), 0);
  assert.equal(scene.children.length, 0);
});

void test('the flame noise never takes the sine of a large number, so world-space coordinates stay clean', (): void => {
  const world: World = shapeArena([]);
  const scene: Scene = new Scene();
  const curtains: FireCurtains = createFireCurtains(scene);
  lay(world, 'firewall_segment');
  curtains.update(0.1, world);
  const group: unknown = scene.children[0];
  assert.ok(group instanceof Group);
  const sheet: unknown = group.children[0];
  assert.ok(sheet instanceof Mesh && sheet.material instanceof ShaderMaterial);
  assert.doesNotMatch(sheet.material.fragmentShader, /sin\(/);
  curtains.clear();
});
