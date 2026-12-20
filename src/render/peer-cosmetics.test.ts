import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import type { ChargeCue } from './other-action.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { createPeerCosmetics, PEER_COSMETICS } from './peer-cosmetics.ts';
import type { RemotePeer } from './peer-cosmetics.ts';

const CONTENT: Content = loadContent();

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

function peerAt(world: World, charging: ChargeCue | null): RemotePeer {
  return { id: 'p', actor: { ...world.player, pos: { ...world.player.pos }, moving: false }, charging, chargeTimer: 0, stepAccum: 0, lastX: world.player.pos.x, lastZ: world.player.pos.z };
}

void test('a peer with no charge cue draws no motes and resets its timer', (): void => {
  const world: World = createWorld(CONTENT, { seed: 9, save: null });
  const bursts: BurstOptions[] = [];
  const cosmetics = createPeerCosmetics({ particles: fakeParticles(bursts), reducedMotion: (): boolean => false });
  const peer: RemotePeer = peerAt(world, null);
  peer.chargeTimer = 3;
  cosmetics.step([peer], 0.1, world);
  assert.equal(peer.chargeTimer, 0);
  assert.equal(bursts.length, 0);
});

void test('a charging peer spawns motes on its timer and then waits', (): void => {
  const world: World = createWorld(CONTENT, { seed: 9, save: null });
  const bursts: BurstOptions[] = [];
  const cosmetics = createPeerCosmetics({ particles: fakeParticles(bursts), reducedMotion: (): boolean => false });
  const skill = CONTENT.skills.get('cleave');
  assert.ok(skill !== undefined);
  const peer: RemotePeer = peerAt(world, { skill, charge: 0.5, direction: { x: 0, z: 1 } });
  cosmetics.step([peer], 0.01, world);
  assert.equal(bursts.length, PEER_COSMETICS.chargeMotes);
  assert.equal(peer.chargeTimer, PEER_COSMETICS.chargeEvery);
  cosmetics.step([peer], 0.01, world);
  assert.equal(bursts.length, PEER_COSMETICS.chargeMotes);
});
