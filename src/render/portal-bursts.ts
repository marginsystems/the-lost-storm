import type { Scene } from 'three';
import { Color } from 'three';
import { createGroundLight, flare, GROUND_LIGHT, spread } from './ground-light.ts';
import type { GroundLight } from './ground-light.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import { floorUp } from './terrain-lift.ts';
import type { PortalLook } from './portal-look.ts';
import { PORTAL_LOOKS } from './portal-look.ts';

export const PORTAL_BURST = {
  maxPortals: 16,
  portalRadius: 1.9,
  portalDuration: 0.65,
  portalGlow: 0.9,
  portalFill: 0.22,
  portalWidth: 0.24,
  portalWobble: 0.14,
  portalMotes: 24,
  portalLift: 0.5,
} as const;

const PORTAL_SPRAY: Omit<BurstOptions, 'x' | 'y' | 'z' | 'count' | 'color' | 'dirX' | 'dirZ' | 'spread'> = { speed: { min: 0.6, max: 2.6 }, lift: { min: 1.6, max: 5 }, life: { min: 0.4, max: 0.85 }, size: { min: 0.18, max: 0.42 }, gravity: -0.6, drag: 1.4, jitter: 0.6 };

interface PortalBurst {
  readonly ring: GroundLight;
  age: number;
}

export interface PortalBursts {
  spawn(x: number, z: number, look?: PortalLook): void;
  step(dt: number): void;
  clear(): void;
  count(): number;
}

export interface PortalBurstsDeps {
  readonly scene: Scene;
  readonly particles: ParticleSystem;
}

export function createPortalBursts(deps: PortalBurstsDeps): PortalBursts {
  const { scene, particles } = deps;
  const portals: PortalBurst[] = [];

  return {
    spawn(x: number, z: number, look: PortalLook = PORTAL_LOOKS.plain): void {
      const color: Color = new Color(look.arrival);
      while (portals.length >= PORTAL_BURST.maxPortals) {
        const oldest: PortalBurst | undefined = portals.shift();
        oldest?.ring.dispose();
      }
      const ring: GroundLight = createGroundLight(color, { kind: 'round', radius: PORTAL_BURST.portalRadius, inner: 0, arc: Math.PI * 2 }, { fill: PORTAL_BURST.portalFill, band: 1, width: PORTAL_BURST.portalWidth, wobble: PORTAL_BURST.portalWobble });
      ring.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height + 0.04, z), z);
      ring.front(0);
      ring.pose(PORTAL_BURST.portalGlow, 0);
      scene.add(ring.mesh);
      portals.push({ ring, age: 0 });
      particles.burst({ x, y: PORTAL_BURST.portalLift, z, count: PORTAL_BURST.portalMotes, color, dirX: 0, dirZ: 1, spread: Math.PI * 2, ...PORTAL_SPRAY });
    },
    step(dt: number): void {
      for (let index: number = portals.length - 1; index >= 0; index -= 1) {
        const portal: PortalBurst | undefined = portals[index];
        if (portal === undefined) continue;
        portal.age += dt;
        if (portal.age >= PORTAL_BURST.portalDuration) {
          portal.ring.dispose();
          portals.splice(index, 1);
          continue;
        }
        const share: number = portal.age / PORTAL_BURST.portalDuration;
        portal.ring.front(spread(share));
        portal.ring.pose(PORTAL_BURST.portalGlow * flare(share), portal.age);
      }
    },
    clear(): void {
      for (const portal of portals.splice(0, portals.length)) portal.ring.dispose();
    },
    count: (): number => portals.length,
  };
}
