import type { Color } from 'three';
import type { BodyMaterial, Delivery } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { EffectKit } from './effect-kit.ts';
import { heft } from './effect-kit.ts';
import type { BurstOptions } from './particles.ts';
import { DUST, ROOT } from './effects-palette.ts';
import type { HitBurst } from './hit-burst.ts';
import type { ShotLanding } from './shot-dust.ts';
import { landingMotes, looseMotes } from './shot-dust.ts';

export const HITS = {
  rootRing: 1.1,
  rootSpray: 18,
  heftReach: 0.35,
  heftGround: 0.3,
  heftAhead: 0.25,
  heftDust: 8,
  critLight: 16,
  critHeight: 2.6,
  killWeight: 0.6,
} as const;

export type DamageEvent = Extract<WorldEvent, { type: 'damage' }>;

export interface HitKit {
  readonly kit: EffectKit;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly mark: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly burst: HitBurst;
  readonly density: () => number;
}

export interface HitSparks {
  heftReach(weight: number): number;
  thump(origin: Vec2, direction: Vec2, reach: number, weight: number, color: Color): void;
  flash(event: DamageEvent, color: Color): void;
  rooted(event: DamageEvent): void;
  struck(event: DamageEvent, color: Color, material: BodyMaterial): void;
  loosed(origin: Vec2, direction: Vec2): void;
  landed(this: void, shot: ShotLanding): void;
}

export function strikesAround(delivery: Delivery): boolean {
  return delivery.type === 'arc' || (delivery.type === 'area' && delivery.pushForward);
}

export function createHitSparks({ kit, spray, flashLight, mark, burst, density }: HitKit): HitSparks {
  return {
    heftReach(weight: number): number {
      return 1 + HITS.heftReach * weight;
    },
    thump(origin: Vec2, direction: Vec2, reach: number, weight: number, color: Color): void {
      const aheadX: number = origin.x + direction.x * reach * HITS.heftAhead;
      const aheadZ: number = origin.z + direction.z * reach * HITS.heftAhead;
      kit.ground(aheadX, aheadZ, reach * HITS.heftGround * weight, color);
      spray(aheadX, 0.2, aheadZ, DUST, Math.round(HITS.heftDust * weight), { dirX: direction.x, dirZ: direction.z, spread: 1.6, speed: { min: 1, max: 3.5 }, lift: { min: 0.3, max: 1.4 }, life: { min: 0.35, max: 0.7 }, size: { min: 0.6, max: 1.3 }, gravity: 0.4, drag: 2.6, jitter: 0.5 });
    },
    flash(event: DamageEvent, color: Color): void {
      const struck = event.skill.vfx.impact;
      if (struck !== null && strikesAround(event.skill.delivery)) kit.glow(event.pos.x, event.pos.z, color, struck.flash, event.skill.vfx.light);
    },
    rooted(event: DamageEvent): void {
      if (event.skill.root > 0 && !event.killed) {
        mark(event.pos.x, event.pos.z, HITS.rootRing, ROOT, event.skill.root);
        spray(event.pos.x, 0.3, event.pos.z, ROOT, HITS.rootSpray, { speed: { min: 0.3, max: 1.4 }, lift: { min: 0.2, max: 1.6 }, life: { min: 0.4, max: event.skill.root }, gravity: 1, size: { min: 0.3, max: 0.7 } });
      }
    },
    struck(event: DamageEvent, skillColor: Color, material: BodyMaterial): void {
      const { x, z } = event.direction;
      const length: number = Math.hypot(x, z);
      const weight: number = Math.max(heft(event.skill.shake), event.killed ? HITS.killWeight : 0);
      burst.strike({ x: event.pos.x, z: event.pos.z, dirX: length > 0 ? x / length : 0, dirZ: length > 0 ? z / length : 1, material, weight, crit: event.crit, tint: skillColor.getHex() }, density());
      if (event.crit) flashLight(event.pos.x, HITS.critHeight, event.pos.z, skillColor, HITS.critLight);
    },
    loosed(origin: Vec2, direction: Vec2): void {
      burst.scatter(origin.x, origin.z, looseMotes(origin, direction, density(), Math.random));
    },
    landed(shot: ShotLanding): void {
      burst.scatter(shot.x, shot.z, landingMotes(shot, density(), Math.random));
    },
  };
}
