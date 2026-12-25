import type { ModPair, PackRanks, RankModChoice } from './rank-types.ts';
import type { Content } from './types.ts';

function listed(pairs: readonly ModPair[], one: string, other: string): boolean {
  return pairs.some((pair: ModPair): boolean => pair.includes(one) && pair.includes(other));
}

export function apartProblems(content: Content, need: (ok: boolean, problem: string) => void): void {
  const ranks: PackRanks = content.packRanks;
  const shared: ReadonlySet<string> = new Set<string>(ranks.pool.filter((entry: RankModChoice): boolean => !entry.leader).map((entry: RankModChoice): string => entry.mod));
  for (const [first, second] of content.runTable.apart ?? []) {
    for (const id of [first, second]) need(shared.has(id), `the Descent keeps ${id} apart, which is not a power a pack can roll`);
    need(!listed(ranks.apart, first, second), `the Descent keeps ${first} and ${second} apart, which every pack already does`);
  }
}
