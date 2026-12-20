import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { createPortalBursts, PORTAL_BURST } from './portal-bursts.ts';

function fakeParticles(bursts: BurstOptions[]): ParticleSystem {
  return {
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
}

void test('a portal burst adds a ring and motes, caps at the maximum and expires', (): void => {
  const scene: Scene = new Scene();
  const bursts: BurstOptions[] = [];
  const portals = createPortalBursts({ scene, particles: fakeParticles(bursts) });
  for (let index: number = 0; index < PORTAL_BURST.maxPortals + 3; index += 1) portals.spawn(index, 2);
  assert.equal(portals.count(), PORTAL_BURST.maxPortals);
  assert.equal(scene.children.length, PORTAL_BURST.maxPortals);
  assert.equal(bursts.length, PORTAL_BURST.maxPortals + 3);
  assert.equal(bursts[0]?.count, PORTAL_BURST.portalMotes);
  portals.step(PORTAL_BURST.portalDuration + 0.1);
  assert.equal(portals.count(), 0);
  assert.equal(scene.children.length, 0);
});

void test('clearing removes every portal ring', (): void => {
  const scene: Scene = new Scene();
  const portals = createPortalBursts({ scene, particles: fakeParticles([]) });
  portals.spawn(1, 1);
  portals.spawn(2, 2);
  portals.clear();
  assert.equal(portals.count(), 0);
  assert.equal(scene.children.length, 0);
});
