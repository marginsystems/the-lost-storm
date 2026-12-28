import { easeInOut } from './motion-blend.ts';

export const ACTOR = {
  turnRate: 22,
  spinFade: 0.12,
  spinPose: 0.5,
  pushOffFade: 0.17,
  shortStride: 3.8,
  walkStride: 0.93,
  jogStride: 6.6,
  pivotBoost: 0.12,
  plantRelease: 0.52,
  plantFade: 0.16,
  plantRate: 0.23,
  locomotionFade: 0.14,
  actionFade: 0.05,
  actionTail: 0.22,
  heroBlend: 0.1,
  heroTail: 0.04,
  linkWindow: 0.26,
  hitFade: 0.05,
  breakFade: 0.15,
  hitSpeed: 1.7,
  hitTime: 0.28,
  recoverFade: 0.3,
  flinchFade: 0.08,
  heldPace: 0.04,
  deathFade: 0.1,
  hostileHover: 0xff5a3c,
  friendlyHover: 0xffd9a0,
  npcTurnRate: 6,
  minHitSpeed: 0.35,
  maxActionSpeed: 5,
  minFollowSpeed: 0.6,
  deathSpeed: 1.25,
  settleTime: 3.4,
  riseDepth: 2.4,
  standFade: 0.45,
  fallTime: 0.9,
  fallDepth: 0.6,
  dropTime: 0.45,
  bobHeight: 0.07,
  bobRate: 2.3,
} as const;

export function easeIn(share: number): number {
  const clampedShare: number = Math.min(1, Math.max(0, share));
  return clampedShare * clampedShare;
}

export function liftAt(lift: number, scale: number, deadTime: number | null, clock: number): number {
  if (lift <= 0) return 0;
  if (deadTime !== null) return lift * scale * (1 - easeIn(deadTime / ACTOR.dropTime));
  return lift * scale + Math.sin(clock * ACTOR.bobRate) * ACTOR.bobHeight * scale;
}

export function fallAt(deadTime: number): number {
  return easeInOut(deadTime / ACTOR.fallTime);
}
