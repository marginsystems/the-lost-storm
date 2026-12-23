import type { DepthLaw, RunCondition } from '../content/run-table-types.ts';
import type { Content } from '../content/types.ts';
import { keptApart } from './ranks.ts';
import type { RunPin } from './run-types.ts';

export function lawAt(content: Content, depth: number): DepthLaw | null {
  return (content.runTable.laws ?? []).findLast((law: DepthLaw): boolean => law.from <= depth) ?? null;
}

export function heldByLaw(content: Content, conditionId: string, depth: number): DepthLaw | null {
  const law: DepthLaw | null = lawAt(content, depth);
  const mods: readonly string[] = content.runTable.conditions.find((entry: RunCondition): boolean => entry.id === conditionId)?.shape.mods ?? [];
  const held: boolean = law !== null && mods.some((mod: string): boolean => law.shape.mods.some((own: string): boolean => own === mod || keptApart(content.packRanks.apart, own, mod)));
  return held ? law : null;
}

export function openPins(content: Content, pins: readonly RunPin[], depth: number): RunPin[] {
  return pins.filter((pin: RunPin): boolean => heldByLaw(content, pin.condition, depth) === null);
}
