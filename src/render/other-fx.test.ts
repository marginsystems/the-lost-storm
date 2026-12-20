import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { createOtherFx, OTHER_FX } from './other-fx.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';

const CONTENT: Content = loadContent();

function hideoutWorld(): World {
  const world: World = createWorld(CONTENT, { seed: 9, save: null });
  const zone = CONTENT.zones.get('hideout');
  assert.ok(zone !== undefined);
  world.zone = zone;
  return world;
}

function fakeParticles(): { readonly bursts: BurstOptions[]; readonly system: ParticleSystem } {
  const bursts: BurstOptions[] = [];
  const system: ParticleSystem = {
    burst(options: BurstOptions): void {
      bursts.push(options);
    },
    update(): void {
      return;
    },
    clear(): void {
      bursts.length = 0;
    },
    setDensity(): void {
      return;
    },
  };
  return { bursts, system };
}

void test('other-fx exposes remote entities via shallow fxWorld without mutating real world and enforces caps', (): void => {
  const world: World = hideoutWorld();
  const scene: Scene = new Scene();
  const seen: WorldEvent[] = [];
  const { bursts, system } = fakeParticles();
  const fx = createOtherFx({
    scene,
    content: CONTENT,
    effects: {
      handle(events: readonly WorldEvent[]): void {
        seen.push(...events);
      },
    },
    particles: system,
  });

  const start = world.zone.playerStart;
  const actor = fx.syncPose('p1', { x: start.x, z: start.z, facing: 0, moving: false, speed: 0, action: null, charging: null }, world);
  assert.ok(actor.id <= OTHER_FX.actorIdBase);
  assert.equal(world.heroes.length, 1);
  assert.equal(fx.fxWorld(world).heroes.length, 2);

  for (let i: number = 0; i < OTHER_FX.maxProjectilesPerPlayer + 4; i += 1) {
    fx.apply('p1', { kind: 'projectile', skill: 'storm_bolt', fromX: start.x, fromZ: start.z, dirX: 1, dirZ: 0, range: 12, speed: 10 }, world);
  }
  assert.equal(fx.stats().projectiles, OTHER_FX.maxProjectilesPerPlayer);
  assert.equal(world.projectiles.length, 0);
  assert.equal(fx.fxWorld(world).projectiles.length, OTHER_FX.maxProjectilesPerPlayer);

  fx.step(2, world);
  assert.equal(fx.stats().projectiles, 0);
  assert.ok(seen.some((event: WorldEvent): boolean => event.type === 'projectile_end'));

  fx.apply('p1', { kind: 'area', skill: 'standing_storm', x: start.x, z: start.z, dirX: 1, dirZ: 0, reach: 0, duration: 2 }, world);
  assert.equal(fx.stats().areas, 1);
  fx.syncPose('p1', { x: start.x + 2, z: start.z + 1, facing: 0, moving: true, speed: 4, action: null, charging: null }, world);
  fx.step(0.6, world);
  const viewArea = fx.fxWorld(world).areas[0];
  assert.ok(viewArea !== undefined);
  assert.equal(viewArea.pos.x, start.x + 2);
  assert.equal(viewArea.pos.z, start.z + 1);
  assert.ok(seen.some((event: WorldEvent): boolean => event.type === 'area' && event.stage === 'pulse' && event.hits === 0));

  fx.apply('p1', { kind: 'summon', skill: 'echo_company', x: start.x, z: start.z }, world);
  fx.apply('p1', { kind: 'portal', x: start.x, z: start.z }, world);
  assert.equal(fx.stats().portals, 1);
  assert.ok(bursts.length >= 1);
  assert.ok(seen.some((event: WorldEvent): boolean => event.type === 'minion_rise'));
  assert.equal(world.minions.length, 0);
  assert.equal(fx.fxWorld(world).minions.length, 1);
  assert.equal(scene.children.length, 1);

  fx.forget('p1', world);
  assert.equal(seen.filter((e: WorldEvent): boolean => e.type === 'minion_fade').length, 1);
  assert.equal(fx.stats().actors, 0);
  assert.equal(fx.fxWorld(world).minions.length, 0);
  assert.equal(fx.stats().areas, 0);

  fx.step(OTHER_FX.portalDuration + 0.1, world);
  assert.equal(fx.stats().portals, 0);
  assert.equal(scene.children.length, 0);
});

void test('remote shades and echoes use the caster rig, slots and lifetimes in the render view alone', (): void => {
  const world: World = hideoutWorld();
  const seen: WorldEvent[] = [];
  const fx = createOtherFx({
    scene: new Scene(), content: CONTENT, particles: fakeParticles().system,
    effects: { handle(events: readonly WorldEvent[]): void { seen.push(...events); } },
  });
  const { x, z } = world.player.pos;
  const hero: string = world.player.hero === 'woman' ? 'man' : 'woman';
  const owner = fx.syncPose('peer', { x, z, hero, facing: 0, moving: false, speed: 0, action: null, charging: null }, world);
  assert.equal(owner.hero, hero);
  for (const skill of ['risen_shade', 'echo_company']) {
    fx.apply('peer', { kind: 'summon', skill, x, z, lifetime: 11.7, slot: 2 }, world);
    const figure = fx.fxWorld(world).minions[0];
    assert.ok(figure !== undefined);
    assert.equal(figure.ownerId, owner.id);
    assert.equal(figure.slot, 2);
    assert.equal(figure.lifetime, 11.7);
    fx.step(1, world);
    assert.ok(figure.moving);
    fx.step(11, world);
    assert.ok(seen.some((e: WorldEvent): boolean => e.type === 'minion_fade' && e.minionId === figure.id));
    fx.step(1, world);
    assert.equal(fx.fxWorld(world).minions.length, 0);
    assert.equal(world.minions.length, 0);
  }
});
