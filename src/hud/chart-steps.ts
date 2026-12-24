import type { Content } from '../../sim/content/types.ts';
import { holdingTrunk, placeLinks, startingPlaces } from '../../sim/progression.ts';

export function stepsFrom(content: Content, allocated: readonly string[], also: readonly string[] = []): ReadonlyMap<string, number> {
  const links: ReadonlyMap<string, readonly string[]> = placeLinks(content);
  const trunk: readonly string[] = holdingTrunk(content, allocated);
  const steps: Map<string, number> = new Map<string, number>([...trunk, ...also].map((id: string): [string, number] => [id, 0]));
  if (trunk.length === 0) for (const id of startingPlaces(content)) if (!steps.has(id)) steps.set(id, 1);
  const queue: string[] = [...steps.keys()];
  for (const at of queue) {
    const reached: number = steps.get(at) ?? 0;
    for (const next of links.get(at) ?? []) {
      if (steps.has(next)) continue;
      steps.set(next, reached + 1);
      queue.push(next);
    }
  }
  return steps;
}
