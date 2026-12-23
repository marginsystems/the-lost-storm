import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { isSolid } from '../../sim/nav/grid.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { ProjectileState, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import type { EffectKit } from './effect-kit.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import { createGhostWaves } from './ghost-wave.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import type { ProjectileViews } from './projectile-views.ts';
import { createProjectileViews } from './projectile-views.ts';
import type { ShotLanding } from './shot-dust.ts';
import { SPENT_SHOTS } from './spent-shots.ts';

const content: Content = loadContent();

interface Range {
  readonly scene: Scene;
  readonly views: ProjectileViews;
  readonly world: World;
  readonly landings: ShotLanding[];
  readonly thrown: number[];
  readonly empty: number;
}

function range(): Range {
  const scene: Scene = new Scene();
  const landings: ShotLanding[] = [];
  const thrown: number[] = [];
  const particles: ParticleSystem = {
    burst: (options: BurstOptions): void => void thrown.push(options.count),
    setDensity(): void {},
    update(): void {},
    clear(): void {},
  };
  const world: World = createWorld(content, { seed: 1, save: null });
  const kit: EffectKit = createEffectKit(scene, particles, (): void => {}, () => KIT_BUDGETS.desktop);
  const views: ProjectileViews = createProjectileViews({
    scene,
    kit,
    waves: createGhostWaves({ parent: scene, spray: (): void => {} }),
    spray: (): void => {},
    ring: (): void => {},
    flashLight: (): void => {},
    colorOf: (hex: string): Color => new Color(hex),
    tintOf: (): null => null,
    landed: (shot: ShotLanding): void => void landings.push(shot),
    still: (): boolean => false,
  });
  return { scene, views, world, landings, thrown, empty: scene.children.length };
}

function shotAt(world: World, x: number, z: number, distanceLeft: number): ProjectileState {
  return { id: 42, ownerId: world.player.id, from: { x, z }, team: 'player', faction: null, skill: must(content.skills.get('quarrel'), 'quarrel'), damageMin: 1, damageMax: 2, damagePercent: 1, critChance: 0, critMultiplier: 1.5, pos: { x, z }, direction: { x: 1, z: 0 }, distanceLeft, pierceLeft: 0, hitIds: [], echo: false };
}

function wallBeside(world: World): { readonly x: number; readonly z: number } {
  const { x, z } = world.player.pos;
  let reach: number = 0;
  while (!isSolid(world.grid, x + reach, z)) reach += 0.3;
  return { x: x + reach, z };
}

function landed(at: Range, x: number, z: number, hit: boolean, distanceLeft: number = 0.2): void {
  const shot: ProjectileState = shotAt(at.world, x, z, distanceLeft);
  at.world.projectiles = [shot];
  at.views.spawn(shot, at.world);
  at.views.update(1 / 60, at.world);
  at.world.projectiles = [];
  at.thrown.length = 0;
  at.views.end({ type: 'projectile_end', id: shot.id, pos: { ...shot.pos }, hit, skill: shot.skill }, at.world);
  at.views.update(1 / 60, at.world);
}

void test('a bolt that strikes a wall chips it, stays in it for a while and then goes', (): void => {
  const at: Range = range();
  const wall = wallBeside(at.world);
  landed(at, wall.x, wall.z, true);
  assert.equal(at.landings[0]?.landing, 'wall');
  assert.deepEqual(at.thrown, []);
  assert.equal(at.scene.children.length, at.empty + 1);
  at.views.update(1, at.world);
  assert.equal(at.scene.children.length, at.empty + 1);
  at.views.update(SPENT_SHOTS.stay + SPENT_SHOTS.sink, at.world);
  assert.equal(at.scene.children.length, at.empty);
});

void test('a bolt at the end of its flight goes into the floor, and one that ends in a body leaves nothing but its streak', (): void => {
  const missed: Range = range();
  landed(missed, missed.world.player.pos.x, missed.world.player.pos.z, false);
  assert.equal(missed.landings[0]?.landing, 'floor');
  assert.deepEqual(missed.thrown, []);
  missed.views.update(1, missed.world);
  assert.equal(missed.scene.children.length, missed.empty + 1);
  const struck: Range = range();
  landed(struck, struck.world.player.pos.x, struck.world.player.pos.z, true);
  assert.equal(struck.landings.length, 0);
  struck.views.update(SPENT_SHOTS.tailTime, struck.world);
  assert.equal(struck.scene.children.length, struck.empty);
});

void test('a bolt cleared out of the air throws no chips and is gone in a tenth of a second', (): void => {
  const at: Range = range();
  landed(at, at.world.player.pos.x, at.world.player.pos.z, false, 9);
  assert.equal(at.landings.length, 0);
  assert.equal(at.scene.children.length, at.empty + 1);
  at.views.update(SPENT_SHOTS.tailTime, at.world);
  assert.equal(at.scene.children.length, at.empty);
});

void test('leaving the zone takes every spent bolt along', (): void => {
  const at: Range = range();
  landed(at, at.world.player.pos.x, at.world.player.pos.z, false);
  at.views.clear();
  assert.equal(at.scene.children.length, at.empty);
});
