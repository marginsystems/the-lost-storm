import type { LineDef } from '../content/types.ts';
import type { World } from './types.ts';

function freshPools(world: World, speaker: string, pools: readonly (readonly string[])[]): readonly (readonly string[])[] {
  const last: string | undefined = world.lastSaid[speaker];
  const kept: (readonly string[])[] = pools.map((pool: readonly string[]): readonly string[] => pool.filter((id: string): boolean => id !== last)).filter((pool: readonly string[]): boolean => pool.length > 0);
  return kept.length > 0 ? kept : pools.filter((pool: readonly string[]): boolean => pool.length > 0);
}

export function pickLine(world: World, speaker: string, pools: readonly (readonly string[])[]): LineDef | null {
  const fresh: readonly (readonly string[])[] = freshPools(world, speaker, pools);
  const pool: readonly string[] | undefined = fresh[fresh.length > 1 ? world.rng.int(0, fresh.length - 1) : 0];
  const lineId: string | undefined = pool === undefined ? undefined : pool[pool.length > 1 ? world.rng.int(0, pool.length - 1) : 0];
  const line: LineDef | undefined = lineId === undefined ? undefined : world.content.lines.get(lineId);
  if (line === undefined) return null;
  world.lastSaid[speaker] = line.id;
  return line;
}
