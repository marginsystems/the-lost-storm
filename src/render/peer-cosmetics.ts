import { Color } from 'three';
import type { PlayerState, World } from '../../sim/world/types.ts';
import type { ChargeCue } from './other-action.ts';
import { footfallAt } from './hero-footfall.ts';
import type { ParticleSystem } from './particles.ts';

export const PEER_COSMETICS = {
  stepEvery: 1.65,
  footMinSpeed: 0.4,
  chargeEvery: 0.05,
  chargeMotes: 2,
  chargeReach: 1.4,
  chargeHeight: 1.9,
} as const;

export interface RemotePeer {
  readonly id: string;
  readonly actor: PlayerState;
  charging: ChargeCue | null;
  chargeTimer: number;
  stepAccum: number;
  lastX: number;
  lastZ: number;
}

export interface PeerCosmetics {
  step(peers: Iterable<RemotePeer>, dt: number, world: World): void;
}

export interface PeerCosmeticsDeps {
  readonly particles: ParticleSystem;
  readonly reducedMotion: () => boolean;
}

export function createPeerCosmetics(deps: PeerCosmeticsDeps): PeerCosmetics {
  const { particles } = deps;
  const colors: Map<string, Color> = new Map<string, Color>();

  const colorOf = (hex: string): Color => {
    const cached: Color | undefined = colors.get(hex);
    if (cached !== undefined) return cached;
    const created: Color = new Color(hex);
    colors.set(hex, created);
    return created;
  };

  return {
    step(peers: Iterable<RemotePeer>, dt: number, world: World): void {
      const reduced: boolean = deps.reducedMotion();
      for (const peer of peers) {
        const { actor } = peer;
        const dx: number = actor.pos.x - peer.lastX;
        const dz: number = actor.pos.z - peer.lastZ;
        const moved: number = Math.hypot(dx, dz);
        peer.lastX = actor.pos.x;
        peer.lastZ = actor.pos.z;
        const onFoot: boolean = actor.moving && actor.gait >= PEER_COSMETICS.footMinSpeed && actor.action?.skill.press?.type !== 'travel' && actor.action?.skill.delivery.type !== 'dash';
        if (onFoot && moved > 1e-4 && moved < 4) {
          peer.stepAccum += moved;
          if (peer.stepAccum >= PEER_COSMETICS.stepEvery) {
            peer.stepAccum = 0;
            footfallAt(particles, world, actor.pos, { x: dx / moved, z: dz / moved }, reduced);
          }
        } else if (!actor.moving) {
          peer.stepAccum = 0;
        }
        if (peer.charging === null) {
          peer.chargeTimer = 0;
          continue;
        }
        peer.chargeTimer -= dt;
        if (peer.chargeTimer > 0) continue;
        peer.chargeTimer = PEER_COSMETICS.chargeEvery;
        const charge: number = peer.charging.charge;
        const color: Color = colorOf(peer.charging.skill.vfx.color);
        const ax: number = actor.pos.x + peer.charging.direction.x * 0.3;
        const az: number = actor.pos.z + peer.charging.direction.z * 0.3;
        for (let count: number = 0; count < PEER_COSMETICS.chargeMotes; count += 1) {
          const angle: number = Math.random() * Math.PI * 2;
          const reach: number = PEER_COSMETICS.chargeReach * (1.2 - charge * 0.5);
          particles.burst({
            x: ax + Math.sin(angle) * reach,
            y: PEER_COSMETICS.chargeHeight + (Math.random() - 0.3) * reach * 0.6,
            z: az + Math.cos(angle) * reach,
            count: 1,
            color,
            dirX: -Math.sin(angle),
            dirZ: -Math.cos(angle),
            spread: 0.25,
            speed: { min: reach * 2.5, max: reach * 3.5 },
            lift: { min: -0.4, max: 0.4 },
            life: { min: 0.16, max: 0.24 },
            size: { min: 0.14 + charge * 0.18, max: 0.28 + charge * 0.3 },
            gravity: 0,
            drag: 0,
            jitter: 0,
          });
        }
      }
    },
  };
}
