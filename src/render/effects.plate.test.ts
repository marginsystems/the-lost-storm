import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, PointLight, Scene, Vector3, type Object3D } from 'three';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { place } from '../../test/arena-support.ts';
import { shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { createEffects } from './effects.ts';
import { KIT } from './effect-kit.ts';
import { EFFECT_BURSTS } from './effects-bursts.ts';
import { HITS } from './effects-hits.ts';
import { createIsoCamera } from './iso-camera.ts';
import type { ParticleSystem } from './particles.ts';

const quiet: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

function atPeak(world: World, event: WorldEvent, height: number): PointLight | null {
  const scene = new Scene();
  const camera = createIsoCamera(new PerspectiveCamera(), { width: 1920, height: 1080 }, (): boolean => false);
  const effects = createEffects(scene, quiet, camera, (): void => {}, (): boolean => false);
  effects.handle([event], world);
  effects.update(KIT.flashRise, world);
  const lamp = scene.children.find((light: Object3D): light is PointLight => light instanceof PointLight && light.intensity > 0 && Math.abs(light.position.y - height) < 0.01);
  const shown = lamp?.clone() ?? null;
  effects.clear();
  return shown;
}

void test('a critical on reflective armour adds a softer light above the helmet', (): void => {
  const world = shapeArena([]);
  const boss = place(world, 'timekeeper_gatekeeper', { x: 13, z: 15 });
  const hit: WorldEvent = { type: 'damage', targetId: boss.id, sourceId: world.player.id, targetTeam: 'monster', amount: 500, crit: true, killed: false, pos: boss.pos, direction: { x: 1, z: 0 }, skill: shapeSkill('cleave'), burn: false, shoveGraced: false };
  assert.equal(atPeak(world, { ...hit, crit: false }, HITS.critHeight), null);
  const light = atPeak(world, hit, HITS.critHeight);
  assert.ok(light !== null && light.intensity > 0 && light.intensity < HITS.critLight / 2);
});

void test('melee light reads the post-sync weapon once on the damage frame and clears with a zone change', (): void => {
  const world = shapeArena([]);
  const boss = place(world, 'timekeeper_gatekeeper', { x: 13, z: 15 });
  const scene = new Scene();
  const camera = createIsoCamera(new PerspectiveCamera(), { width: 1920, height: 1080 }, (): boolean => false);
  const touch = new Vector3(12.8, world.zone.floorHeight + 1.5, 14.9);
  const queries: number[][] = [];
  const effects = createEffects(scene, quiet, camera, (): void => {}, (): boolean => false, undefined, undefined, undefined, undefined, (source: number, target: number): Vector3 => {
    queries.push([source, target]);
    return touch;
  });
  const hit: WorldEvent = { type: 'damage', targetId: boss.id, sourceId: world.player.id, targetTeam: 'monster', amount: 500, crit: true, killed: false, pos: boss.pos, direction: { x: 1, z: 0 }, skill: shapeSkill('cleave'), burn: false, shoveGraced: false };
  effects.handle([hit], world);
  assert.equal(queries.length, 0);
  touch.y -= 0.35;
  effects.update(KIT.flashRise, world);
  assert.deepEqual(queries, [[world.player.id, boss.id]]);
  const light = scene.children.find((node: Object3D): boolean => node instanceof PointLight && node.intensity > 0 && node.position.distanceTo(new Vector3(12.8, 1.15, 14.9)) < 1e-6);
  assert.ok(light);
  effects.handle([hit], world);
  effects.clear();
  effects.update(KIT.flashRise, world);
  assert.equal(queries.length, 1);
  effects.handle([{ ...hit, burn: true }], world);
  effects.update(KIT.flashRise, world);
  assert.equal(queries.length, 1);
  effects.clear();
});

void test('a replayed monster sweep keeps its timing and a distinct amber flash', (): void => {
  const world = shapeArena([]);
  const boss = place(world, 'timekeeper_gatekeeper', { x: 13, z: 15 });
  const echo: WorldEvent = { type: 'skill_impact', actorId: boss.id, team: 'monster', skill: shapeSkill('gate_replay'), origin: boss.pos, direction: { x: 1, z: 0 }, hits: 0, echo: true };
  const light = atPeak(world, echo, EFFECT_BURSTS.echoHeight);
  assert.ok(light !== null && light.color.r > light.color.g * 2 && light.color.g > light.color.b * 2);
  assert.equal(light.intensity, EFFECT_BURSTS.echoLight);
});
