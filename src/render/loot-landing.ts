import { Color } from 'three';
import type { EffectBurstKit } from './effects-bursts.ts';
import type { MarkerChoice } from './loot-marker.ts';
import type { BurstOptions } from './particles.ts';

export const LANDING = {
  dustCount: 9,
  goldDust: 6,
  dustLeast: 2,
  goldSparks: 8,
  glowSparks: 9,
  shaftSparks: 22,
  sparksPerStep: 14,
  sparkLift: 0.12,
  lightHeight: 0.9,
  glowLight: 5,
  shaftLight: 17,
  lightPerStep: 14,
  trailSparks: 2,
  loud: 0.9,
} as const;

export interface LootTouch {
  readonly kind: 'land' | 'trail';
  readonly marker: MarkerChoice;
  readonly strength: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const DUST: Color = new Color(0x2b2f38);
const GOLD: Color = new Color(0xffcf70);
const DUST_SPRAY: Partial<BurstOptions> = { speed: { min: 0.5, max: 1.7 }, lift: { min: 0.12, max: 0.7 }, life: { min: 0.35, max: 0.7 }, size: { min: 0.28, max: 0.62 }, gravity: 0.2, drag: 3.4, jitter: 0.16 };
const SPARK_SPRAY: Partial<BurstOptions> = { speed: { min: 0.8, max: 3 }, lift: { min: 1.4, max: 4.6 }, life: { min: 0.3, max: 0.75 }, size: { min: 0.07, max: 0.17 }, gravity: 8, drag: 1.3, jitter: 0.12 };
const TRAIL_SPRAY: Partial<BurstOptions> = { speed: { min: 0, max: 0.35 }, lift: { min: -0.2, max: 0.4 }, life: { min: 0.22, max: 0.5 }, size: { min: 0.08, max: 0.2 }, gravity: 0.6, drag: 2, jitter: 0.1 };

type LandingKit = Pick<EffectBurstKit, 'spray' | 'flashLight' | 'colorOf'>;

function showTrail(kit: LandingKit, touch: LootTouch): void {
  switch (touch.marker.kind) {
    case 'shaft':
    case 'glow':
      kit.spray(touch.x, touch.y + LANDING.sparkLift, touch.z, kit.colorOf(touch.marker.color), touch.marker.kind === 'shaft' ? LANDING.trailSparks : 1, TRAIL_SPRAY);
      return;
    case 'none':
    case 'gold':
    case 'bolt':
      return;
  }
}

export function showTouch(kit: LandingKit, touch: LootTouch): void {
  if (touch.kind === 'trail') {
    showTrail(kit, touch);
    return;
  }
  const { marker, strength, x, z } = touch;
  kit.spray(x, LANDING.sparkLift, z, DUST, Math.max(LANDING.dustLeast, Math.round((marker.kind === 'gold' ? LANDING.goldDust : LANDING.dustCount) * strength)), DUST_SPRAY);
  if (strength < LANDING.loud) return;
  switch (marker.kind) {
    case 'gold':
      kit.spray(x, LANDING.sparkLift, z, GOLD, LANDING.goldSparks, SPARK_SPRAY);
      return;
    case 'glow':
      kit.spray(x, LANDING.sparkLift, z, kit.colorOf(marker.color), LANDING.glowSparks, SPARK_SPRAY);
      kit.flashLight(x, LANDING.lightHeight, z, kit.colorOf(marker.color), LANDING.glowLight);
      return;
    case 'shaft':
      kit.spray(x, LANDING.sparkLift, z, kit.colorOf(marker.color), LANDING.shaftSparks + LANDING.sparksPerStep * marker.step, SPARK_SPRAY);
      kit.flashLight(x, LANDING.lightHeight, z, kit.colorOf(marker.color), LANDING.shaftLight + LANDING.lightPerStep * marker.step);
      return;
    case 'none':
    case 'bolt':
      return;
  }
}
