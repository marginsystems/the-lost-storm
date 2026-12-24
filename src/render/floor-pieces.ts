import type { Work } from '../../sim/work.ts';

export const FLOOR_PIECES = { metres: 20, patchesPerStep: 8192 } as const;

export interface PatchedFloor {
  readonly positions: readonly number[];
  readonly indices: readonly number[];
  readonly firstVertices: readonly number[];
  readonly firstIndices: readonly number[];
}

export interface FloorPiece {
  readonly firstVertex: number;
  readonly vertices: number;
  readonly firstIndex: number;
  readonly indices: number;
}

export interface FloorOrder {
  readonly vertices: Uint32Array;
  readonly indices: Uint32Array;
  readonly pieces: readonly FloorPiece[];
}

function middle(positions: readonly number[], axis: number, from: number, to: number): number {
  let low: number = Infinity;
  let high: number = -Infinity;
  for (let vertex: number = from; vertex < to; vertex += 1) {
    const value: number = positions[vertex * 3 + axis] ?? 0;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  return (low + high) / 2;
}

function* patchesByPiece(floor: PatchedFloor): Work<readonly (readonly number[])[]> {
  const pieces: Map<string, number[]> = new Map<string, number[]>();
  const vertexEnd: number = floor.positions.length / 3;
  for (const [patch, from] of floor.firstVertices.entries()) {
    if (patch % FLOOR_PIECES.patchesPerStep === 0) yield;
    const to: number = floor.firstVertices[patch + 1] ?? vertexEnd;
    const key: string = `${Math.floor(middle(floor.positions, 0, from, to) / FLOOR_PIECES.metres)}:${Math.floor(middle(floor.positions, 2, from, to) / FLOOR_PIECES.metres)}`;
    const piece: number[] | undefined = pieces.get(key);
    if (piece === undefined) pieces.set(key, [patch]);
    else piece.push(patch);
  }
  return [...pieces.values()];
}

export function* floorOrderWork(floor: PatchedFloor): Work<FloorOrder> {
  const grouped: readonly (readonly number[])[] = yield* patchesByPiece(floor);
  yield;
  const vertices: Uint32Array = new Uint32Array(floor.positions.length / 3);
  const indices: Uint32Array = new Uint32Array(floor.indices.length);
  const pieces: FloorPiece[] = [];
  let vertex: number = 0;
  let index: number = 0;
  for (const patches of grouped) {
    const firstVertex: number = vertex;
    const firstIndex: number = index;
    for (const patch of patches) {
      const from: number = floor.firstVertices[patch] ?? 0;
      const to: number = floor.firstVertices[patch + 1] ?? vertices.length;
      const moved: number = vertex - from;
      for (let old: number = from; old < to; old += 1) vertices[old + moved] = old;
      vertex += to - from;
      const indexEnd: number = floor.firstIndices[patch + 1] ?? indices.length;
      for (let old: number = floor.firstIndices[patch] ?? 0; old < indexEnd; old += 1) {
        indices[index] = (floor.indices[old] ?? 0) + moved;
        index += 1;
      }
    }
    pieces.push({ firstVertex, vertices: vertex - firstVertex, firstIndex, indices: index - firstIndex });
  }
  return { vertices, indices, pieces };
}
