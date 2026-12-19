import { distance } from '../../sim/math.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';

const FOLLOW = { minMs: 32, maxMs: 100, snap: 2 } as const;

interface Track {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly at: number;
  readonly duration: number;
}

export interface Companions {
  restore(): void;
  sample(at: number): void;
  show(at: number): void;
  reset(): void;
}

function position(track: Track, at: number): Vec2 {
  const weight: number = Math.min(1, Math.max(0, (at - track.at) / track.duration));
  return { x: track.from.x + weight * (track.to.x - track.from.x), z: track.from.z + weight * (track.to.z - track.from.z) };
}

export function companions(world: World): Companions {
  const tracks: Map<number, Track> = new Map();
  return {
    restore(): void {
      for (const hero of world.heroes) {
        const track: Track | undefined = tracks.get(hero.id);
        if (hero !== world.player && track !== undefined) hero.pos = track.to;
      }
    },
    sample(at: number): void {
      for (const id of tracks.keys()) if (!world.heroes.some((hero: PlayerState): boolean => hero.id === id && hero.alive)) tracks.delete(id);
      for (const hero of world.heroes) {
        if (hero === world.player || !hero.alive) continue;
        const last: Track | undefined = tracks.get(hero.id);
        const from: Vec2 = last === undefined ? hero.pos : position(last, at);
        const duration: number = Math.min(FOLLOW.maxMs, Math.max(FOLLOW.minMs, at - (last?.at ?? at)));
        tracks.set(hero.id, { from: distance(from, hero.pos) > FOLLOW.snap ? hero.pos : from, to: hero.pos, at, duration });
      }
    },
    show(at: number): void {
      for (const hero of world.heroes) {
        const track: Track | undefined = tracks.get(hero.id);
        if (hero !== world.player && track !== undefined) hero.pos = position(track, at);
      }
    },
    reset(): void {
      tracks.clear();
    },
  };
}
