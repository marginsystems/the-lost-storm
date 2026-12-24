import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { Work } from '../../sim/work.ts';
import type { WallLists } from './cave-wall-parts.ts';
import { bodyFirst, withShadow } from './cave-wall-parts.ts';
import type { WallBatch } from './cave-walls.ts';
import { simplifierReady } from './shadow-caster.ts';

export const WALL_SHADOW = { error: 0.02, axes: 3, smallest: 0 } as const;

export interface WallShadow {
  readonly indices: Uint32Array;
  readonly error: number;
}

export interface WallTile {
  readonly batch: WallBatch;
  readonly lists: WallLists;
}

export function wallShadow(indices: readonly number[], positions: readonly number[]): WallShadow | null {
  if (!simplifierReady()) return null;
  const [kept, error]: [Uint32Array, number] = MeshoptSimplifier.simplify(new Uint32Array(indices), new Float32Array(positions), WALL_SHADOW.axes, WALL_SHADOW.smallest, WALL_SHADOW.error, ['LockBorder', 'ErrorAbsolute']);
  return kept.length === 0 ? null : { indices: kept, error };
}

export function* wallTiles(batches: readonly WallBatch[], shadows: boolean): Work<readonly WallTile[]> {
  const tiles: WallTile[] = [];
  for (const batch of batches) {
    const shadow: WallShadow | null = shadows ? wallShadow(batch.indices, batch.positions) : null;
    tiles.push({ batch, lists: withShadow(bodyFirst(batch.indices, batch.covers), shadow?.indices ?? null) });
    yield;
  }
  return tiles;
}
