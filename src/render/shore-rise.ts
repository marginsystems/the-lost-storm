import type { ShorePlace } from './shore-place.ts';
import { placeToDraw, samePlace } from './shore-place.ts';

export const SHORE_RISE = {
  stiffness: 5,
  leaving: 8,
  sunk: 3.2,
  settled: 0.0005,
} as const;

export interface ShoreRise {
  share: number;
  speed: number;
  seen: boolean;
  place: ShorePlace | null;
}

export function createShoreRise(): ShoreRise {
  return { share: 0, speed: 0, seen: false, place: null };
}

export function stepShoreRise(rise: ShoreRise, wanted: ShorePlace | null, dt: number): number {
  const arriving: boolean = !rise.seen;
  const place: ShorePlace | null = placeToDraw(rise.place, wanted, rise.share);
  const fresh: boolean = !samePlace(rise.place, place);
  rise.seen = true;
  rise.place = place;
  if (arriving || fresh || place === null) {
    rise.share = arriving && place !== null ? 1 : 0;
    rise.speed = 0;
    return rise.share;
  }
  const staying: boolean = samePlace(place, wanted);
  const goal: number = staying ? 1 : 0;
  const stiffness: number = staying ? SHORE_RISE.stiffness : SHORE_RISE.leaving;
  const away: number = rise.share - goal;
  const pull: number = (rise.speed + stiffness * away) * dt;
  const fade: number = Math.exp(-stiffness * dt);
  rise.share = Math.min(1, Math.max(0, goal + (away + pull) * fade));
  rise.speed = (rise.speed - stiffness * pull) * fade;
  if (Math.abs(goal - rise.share) < SHORE_RISE.settled) rise.share = goal;
  return rise.share;
}

export function sunkBy(share: number): number {
  return (share - 1) * SHORE_RISE.sunk;
}
