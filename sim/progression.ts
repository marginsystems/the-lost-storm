import type { Content, SkillTreeNodeDef, SkillVariant, XpAfter, XpCurve, XpGap, XpReduction } from './content/types.ts';
import { specialtyClosed, withinSpecialtyLimit } from './specialty.ts';

export interface XpResult {
  readonly level: number;
  readonly xp: number;
  readonly levelsGained: number;
}

export function xpToNextLevel(curve: XpCurve, level: number): number {
  const after: XpAfter | null = curve.after;
  const further: XpAfter | null = curve.further ?? null;
  if (after === null) {
    if (further === null || level <= further.from) return Math.round(curve.base * Math.pow(curve.growth, level - 1));
    return Math.round(curve.base * Math.pow(curve.growth, further.from - 1) * Math.pow(further.growth, level - further.from));
  }
  if (level <= after.from) return Math.round(curve.base * Math.pow(curve.growth, level - 1));
  if (further === null || level <= further.from) return Math.round(curve.base * Math.pow(curve.growth, after.from - 1) * Math.pow(after.growth, level - after.from));
  return Math.round(curve.base * Math.pow(curve.growth, after.from - 1) * Math.pow(after.growth, further.from - after.from) * Math.pow(further.growth, level - further.from));
}

export function xpToReach(curve: XpCurve, level: number, xp: number, target: number): number {
  const goal: number = Math.min(target, curve.maxLevel);
  let needed: number = -xp;
  for (let step: number = level; step < goal; step += 1) needed += xpToNextLevel(curve, step);
  return level >= goal ? 0 : Math.max(0, needed);
}

export function gapBand(gap: XpGap, heroLevel: number): number {
  return gap.band + Math.floor(heroLevel / gap.widenEvery);
}

export function gapScale(gap: XpGap, heroLevel: number, foeLevel: number): number {
  if (foeLevel > heroLevel && !gap.above) return 1;
  const excess: number = Math.max(0, Math.abs(heroLevel - foeLevel) - gapBand(gap, heroLevel));
  if (excess === 0) return 1;
  return Math.max(gap.floor, 1 / (1 + Math.pow(excess / gap.soft, gap.power)));
}

export function xpLevel(gap: XpGap, heroLevel: number, foeLevel: number): number {
  return gap.aboveLevels === null ? foeLevel : Math.min(foeLevel, heroLevel + gap.aboveLevels);
}

export function xpReduction(gap: XpGap, heroLevel: number, foeLevel: number): XpReduction | null {
  const share: number = gapScale(gap, heroLevel, foeLevel);
  if (share >= 1) return null;
  return { side: foeLevel < heroLevel ? 'below' : 'above', share };
}

export function applyXp(curve: XpCurve, level: number, xp: number, gained: number): XpResult {
  let nextLevel: number = level;
  let nextXp: number = xp + gained;
  while (nextLevel < curve.maxLevel && nextXp >= xpToNextLevel(curve, nextLevel)) {
    nextXp -= xpToNextLevel(curve, nextLevel);
    nextLevel += 1;
  }
  if (nextLevel >= curve.maxLevel) nextXp = Math.min(nextXp, xpToNextLevel(curve, nextLevel));
  return { level: nextLevel, xp: nextXp, levelsGained: nextLevel - level };
}

const NODES: WeakMap<readonly SkillTreeNodeDef[], ReadonlyMap<string, SkillTreeNodeDef>> = new WeakMap<readonly SkillTreeNodeDef[], ReadonlyMap<string, SkillTreeNodeDef>>();

function nodeIndex(content: Content): ReadonlyMap<string, SkillTreeNodeDef> {
  const cached: ReadonlyMap<string, SkillTreeNodeDef> | undefined = NODES.get(content.skillTree);
  if (cached !== undefined) return cached;
  const index: Map<string, SkillTreeNodeDef> = new Map<string, SkillTreeNodeDef>();
  for (const node of content.skillTree) index.set(node.id, node);
  NODES.set(content.skillTree, index);
  return index;
}

export function findNode(content: Content, nodeId: string): SkillTreeNodeDef | null {
  return nodeIndex(content).get(nodeId) ?? null;
}

export function isStartingPlace(node: SkillTreeNodeDef): boolean {
  return node.requires.length === 0;
}

const LINKS: WeakMap<Content, ReadonlyMap<string, readonly string[]>> = new WeakMap<Content, ReadonlyMap<string, readonly string[]>>();

export function placeLinks(content: Content): ReadonlyMap<string, readonly string[]> {
  const cached: ReadonlyMap<string, readonly string[]> | undefined = LINKS.get(content);
  if (cached !== undefined) return cached;
  const links: Map<string, string[]> = new Map<string, string[]>(content.skillTree.map((node: SkillTreeNodeDef): [string, string[]] => [node.id, []]));
  for (const node of content.skillTree) {
    for (const other of node.requires) {
      const near: string[] | undefined = links.get(other);
      const own: string[] | undefined = links.get(node.id);
      if (near === undefined || own === undefined) continue;
      if (!own.includes(other)) own.push(other);
      if (!near.includes(node.id)) near.push(node.id);
    }
  }
  LINKS.set(content, links);
  return links;
}

export function startingPlaces(content: Content): string[] {
  return content.skillTree.filter(isStartingPlace).map((node: SkillTreeNodeDef): string => node.id);
}

function startsAt(content: Content, id: string): boolean {
  const node: SkillTreeNodeDef | null = findNode(content, id);
  return node !== null && isStartingPlace(node);
}

export function holdingParts(content: Content, allocated: readonly string[]): string[][] {
  const links: ReadonlyMap<string, readonly string[]> = placeLinks(content);
  const held: ReadonlySet<string> = new Set<string>(allocated.filter((id: string): boolean => links.has(id)));
  const seen: Set<string> = new Set<string>();
  const parts: string[][] = [];
  for (const id of allocated) {
    if (!held.has(id) || seen.has(id)) continue;
    const part: string[] = [id];
    seen.add(id);
    for (let index: number = 0; index < part.length; index += 1) {
      const at: string | undefined = part[index];
      for (const next of at === undefined ? [] : (links.get(at) ?? [])) {
        if (!held.has(next) || seen.has(next)) continue;
        seen.add(next);
        part.push(next);
      }
    }
    parts.push(part);
  }
  return parts;
}

function rooted(content: Content, part: readonly string[]): boolean {
  return part.some((id: string): boolean => startsAt(content, id));
}

export function holdingTrunk(content: Content, allocated: readonly string[]): string[] {
  const parts: readonly string[][] = holdingParts(content, allocated);
  const candidates: readonly string[][] = parts.some((part: readonly string[]): boolean => rooted(content, part)) ? parts.filter((part: readonly string[]): boolean => rooted(content, part)) : parts;
  return candidates.reduce<string[]>((best: string[], part: string[]): string[] => (part.length > best.length ? part : best), []);
}

export type JoinBlock = 'begin' | 'connect' | 'branch';

export function joinBlock(content: Content, allocated: readonly string[], node: SkillTreeNodeDef, trunk: readonly string[] = holdingTrunk(content, allocated)): JoinBlock | null {
  if (trunk.length === 0) return isStartingPlace(node) ? null : 'begin';
  const near: readonly string[] = placeLinks(content).get(node.id) ?? [];
  if (near.some((id: string): boolean => trunk.includes(id))) return null;
  return near.some((id: string): boolean => allocated.includes(id)) ? 'branch' : 'connect';
}

export function offersChange(content: Content, allocated: readonly string[], skill: string, becomes: string): boolean {
  for (const id of allocated) {
    const node: SkillTreeNodeDef | null = findNode(content, id);
    if (node !== null && node.variants.some((variant: SkillVariant): boolean => variant.skill === skill && variant.becomes === becomes)) return true;
  }
  return false;
}

export interface HeldChange {
  readonly becomes: string;
  readonly place: SkillTreeNodeDef;
}

export function changesHeld(content: Content, allocated: readonly string[], skill: string): HeldChange[] {
  const held: HeldChange[] = [];
  for (const id of allocated) {
    const place: SkillTreeNodeDef | null = findNode(content, id);
    if (place === null || place.variants.length === 0) continue;
    for (const variant of place.variants) {
      if (variant.skill === skill && !held.some((entry: HeldChange): boolean => entry.becomes === variant.becomes)) held.push({ becomes: variant.becomes, place });
    }
  }
  return held;
}

export function activeChange(content: Content, allocated: readonly string[], changes: Readonly<Record<string, string>>, skill: string): string | null {
  const live: readonly HeldChange[] = changesHeld(content, allocated, skill);
  const chosen: string | undefined = changes[skill];
  return live.find((entry: HeldChange): boolean => entry.becomes === chosen)?.becomes ?? live[0]?.becomes ?? null;
}

export function heldChanges(content: Content, allocated: readonly string[], changes: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(changes).filter(([skill, becomes]: [string, string]): boolean => offersChange(content, allocated, skill, becomes)));
}

export function canAllocate(content: Content, allocated: readonly string[], skillPoints: number, nodeId: string): boolean {
  const node: SkillTreeNodeDef | null = findNode(content, nodeId);
  if (node === null || skillPoints <= 0 || allocated.includes(nodeId)) return false;
  return joinBlock(content, allocated, node) === null && !specialtyClosed(content, allocated, node);
}

export type RefundBlock = 'not_held' | 'root' | 'split';

function unrooted(content: Content, parts: readonly (readonly string[])[]): number {
  return parts.filter((part: readonly string[]): boolean => !rooted(content, part)).length;
}

export function refundBlock(content: Content, allocated: readonly string[], nodeId: string): RefundBlock | null {
  if (!allocated.includes(nodeId)) return 'not_held';
  const before: readonly string[][] = holdingParts(content, allocated);
  const after: readonly string[][] = holdingParts(content, allocated.filter((id: string): boolean => id !== nodeId));
  if (after.length <= before.length && unrooted(content, after) <= unrooted(content, before)) return null;
  return startsAt(content, nodeId) ? 'root' : 'split';
}

export function canRefund(content: Content, allocated: readonly string[], nodeId: string): boolean {
  return refundBlock(content, allocated, nodeId) === null;
}

export function refundCost(content: Content, level: number, points: number): number {
  return Math.round(points * (content.chart.respec.goldPerPoint + content.chart.respec.goldPerLevel * level));
}

export interface ChartHolder {
  readonly allocated: readonly string[];
  readonly gold: number;
  readonly level: number;
}

export type ChartChange = 'ready' | 'not_allowed' | 'no_gold';

function affordable(content: Content, holder: ChartHolder, points: number): ChartChange {
  return holder.gold < refundCost(content, holder.level, points) ? 'no_gold' : 'ready';
}

export function refundState(content: Content, holder: ChartHolder, nodeId: string): ChartChange {
  return canRefund(content, holder.allocated, nodeId) ? affordable(content, holder, 1) : 'not_allowed';
}

export interface RestartHolder extends ChartHolder {
  readonly freeReset: boolean;
}

export function respecCost(content: Content, holder: RestartHolder): number {
  return holder.freeReset ? 0 : refundCost(content, holder.level, holder.allocated.length);
}

export function respecState(content: Content, holder: RestartHolder): ChartChange {
  if (holder.allocated.length === 0) return 'not_allowed';
  return holder.gold < respecCost(content, holder) ? 'no_gold' : 'ready';
}

export function bankedReset(revision: number, seen: unknown, banked: unknown): boolean {
  return banked === true || typeof seen !== 'number' || seen < revision;
}

export function reachablePlaces(content: Content, listed: readonly string[]): string[] {
  const kept: ReadonlySet<string> = new Set<string>(holdingParts(content, listed).filter((part: readonly string[]): boolean => rooted(content, part)).flat());
  return withinSpecialtyLimit(content, listed.filter((id: string): boolean => kept.has(id)));
}

export interface AdoptedPlaces {
  readonly allocated: readonly string[];
  readonly refund: number;
}

export function adoptLearned(content: Content, learned: unknown, allocated: readonly string[], saved: readonly string[] = allocated): AdoptedPlaces {
  const taken: string[] = [...allocated];
  let refund: number = 0;
  const list: readonly unknown[] = Array.isArray(learned) ? learned : [];
  for (const skill of new Set<unknown>(list)) {
    if (typeof skill !== 'string') continue;
    const choices: SkillTreeNodeDef[] = content.skillTree.filter((entry: SkillTreeNodeDef): boolean => entry.unlock === skill);
    if (choices.some((entry: SkillTreeNodeDef): boolean => taken.includes(entry.id) || saved.includes(entry.id))) continue;
    const node: SkillTreeNodeDef | undefined = choices.find((entry: SkillTreeNodeDef): boolean => !specialtyClosed(content, taken, entry) && (isStartingPlace(entry) || (placeLinks(content).get(entry.id) ?? []).some((id: string): boolean => taken.includes(id))));
    if (node === undefined) {
      if (choices.length > 0) refund += 1;
      continue;
    }
    taken.push(node.id);
  }
  return { allocated: taken, refund };
}
