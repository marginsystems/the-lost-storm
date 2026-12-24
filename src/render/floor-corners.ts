import type { Work } from '../../sim/work.ts';

export const FLOOR_CORNERS = { perStep: 8192 } as const;

const HASH = { x: 73856093, y: 19349663, z: 83492791, fold: 15 } as const;

export interface CornerLane {
  readonly values: readonly number[];
  readonly width: number;
}

export interface SharedCorners {
  readonly vertices: Uint32Array;
  readonly indices: Uint32Array;
}

function sameCorner(lanes: readonly CornerLane[], a: number, b: number): boolean {
  for (const { values, width } of lanes) {
    for (let at: number = 0; at < width; at += 1) if (Math.fround(values[a * width + at] ?? 0) !== Math.fround(values[b * width + at] ?? 0)) return false;
  }
  return true;
}

function placeHash(): (x: number, y: number, z: number) => number {
  const place: Float32Array = new Float32Array(3);
  const bits: Uint32Array = new Uint32Array(place.buffer);
  return (x: number, y: number, z: number): number => {
    place[0] = x;
    place[1] = y;
    place[2] = z;
    const mixed: number = Math.imul(bits[0] ?? 0, HASH.x) ^ Math.imul(bits[1] ?? 0, HASH.y) ^ Math.imul(bits[2] ?? 0, HASH.z);
    return (mixed ^ (mixed >>> HASH.fold)) >>> 0;
  };
}

export function* sharedCornersWork(positions: readonly number[], lanes: readonly CornerLane[], indices: Uint32Array): Work<SharedCorners> {
  const count: number = positions.length / 3;
  const slots: number = 2 ** Math.ceil(Math.log2(count * 2 + 1));
  const table: Uint32Array = new Uint32Array(slots);
  const moved: Uint32Array = new Uint32Array(count);
  const kept: Uint32Array = new Uint32Array(count);
  const shared: Uint32Array = new Uint32Array(indices.length);
  const hashOf = placeHash();
  let used: number = 0;
  const settle = (vertex: number): number => {
    let slot: number = hashOf(positions[vertex * 3] ?? 0, positions[vertex * 3 + 1] ?? 0, positions[vertex * 3 + 2] ?? 0) % slots;
    for (;;) {
      const held: number = table[slot] ?? 0;
      if (held === 0) {
        kept[used] = vertex;
        used += 1;
        table[slot] = used;
        return used;
      }
      if (sameCorner(lanes, vertex, kept[held - 1] ?? 0)) return held;
      slot = (slot + 1) % slots;
    }
  };
  for (const [at, vertex] of indices.entries()) {
    if (at % FLOOR_CORNERS.perStep === 0) yield;
    const known: number = moved[vertex] ?? 0;
    const held: number = known === 0 ? settle(vertex) : known;
    moved[vertex] = held;
    shared[at] = held - 1;
  }
  return { vertices: kept.slice(0, used), indices: shared };
}
