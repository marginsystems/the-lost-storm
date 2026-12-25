import type { LightSeek } from './types.ts';

export const LIGHT_SEEKS = { after: 8, near: 14, ahead: 9, turned: 0.6 } as const;

export function startSeek(away: number, lost: number): LightSeek {
  return { away, lost, closing: false, toward: 0, gained: 0, aside: 0 };
}

export function stepSeek(seek: LightSeek, away: number, walked: number): LightSeek {
  if (walked <= 0) return { ...seek, away, closing: false, aside: 0 };
  const gain: number = seek.away - away;
  if (away <= LIGHT_SEEKS.near) return { ...startSeek(away, 0), closing: gain > 0 };
  if (gain > 0) return { away, lost: seek.lost, closing: true, toward: seek.toward + walked, gained: seek.gained + gain, aside: 0 };
  const aside: number = seek.aside + walked;
  const undone: number = aside >= LIGHT_SEEKS.turned || -gain >= seek.gained ? 1 : -gain / seek.gained;
  return { away, lost: seek.lost + walked + seek.toward * undone, closing: false, toward: seek.toward * (1 - undone), gained: seek.gained * (1 - undone), aside };
}

export function seeksHero(seek: LightSeek, walked: number): boolean {
  return walked > 0 && !seek.closing && seek.lost >= LIGHT_SEEKS.after && seek.away > LIGHT_SEEKS.near;
}
