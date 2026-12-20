import type { Color } from 'three';
import type { Delivery } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { EffectKit } from './effect-kit.ts';
import type { BurstOptions } from './particles.ts';
import { BONE, DUST, ROOT } from './effects-palette.ts';

export const HITS = {
  rootRing: 1.1,
  rootSpray: 18,
  heftReach: 0.35,
  heftGround: 0.3,
  heftAhead: 0.25,
  heftDust: 8,
  critLight: 16,
  critHeight: 2.6,
} as const;

export type DamageEvent = Extract<WorldEvent, { type: 'damage' }>;

export interface HitKit {
  readonly kit: EffectKit;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly mark: (x: number, z: number, radius: number, color: Color, duration: number) => void;
}

export interface HitSparks {
  heftReach(weight: number): number;
  thump(origin: Vec2, direction: Vec2, reach: number, weight: number, color: Color): void;
  flash(event: DamageEvent, color: Color): void;
  rooted(event: DamageEvent): void;
  fleshed(event: DamageEvent, color: Color): void;
}

export function strikesAround(delivery: Delivery): boolean {
  return delivery.type === 'arc' || (delivery.type === 'area' && delivery.pushForward);
}

export function createHitSparks({ kit, spray, flashLight, mark }: HitKit): HitSparks {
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
      if (struck !== null && strikesAround(event.skill.delivery)) kit.impact(event.pos.x, event.pos.z, color, struck, event.skill.vfx.light, 0);
    },
    rooted(event: DamageEvent): void {
      if (event.skill.root > 0 && !event.killed) {
        mark(event.pos.x, event.pos.z, HITS.rootRing, ROOT, event.skill.root);
        spray(event.pos.x, 0.3, event.pos.z, ROOT, HITS.rootSpray, { speed: { min: 0.3, max: 1.4 }, lift: { min: 0.2, max: 1.6 }, life: { min: 0.4, max: event.skill.root }, gravity: 1, size: { min: 0.3, max: 0.7 } });
      }
    },
    fleshed(event: DamageEvent, skillColor: Color): void {
      const count: number = event.crit ? 22 : 11;
      spray(event.pos.x, 1.25, event.pos.z, BONE, count, { dirX: event.direction.x, dirZ: event.direction.z, spread: 1.1, speed: { min: 4, max: event.crit ? 15 : 10 }, lift: { min: 0.5, max: 6 } });
      spray(event.pos.x, 1.25, event.pos.z, skillColor, Math.ceil(count / 2), { dirX: event.direction.x, dirZ: event.direction.z, spread: 1.8, speed: { min: 2, max: 8 }, size: { min: 0.3, max: 0.8 }, life: { min: 0.15, max: 0.4 } });
      if (event.crit) flashLight(event.pos.x, HITS.critHeight, event.pos.z, skillColor, HITS.critLight);
    },
  };
}
