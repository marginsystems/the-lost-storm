import type { ChartPath, Content, SkillTreeNodeDef, SkillVariant } from '../../sim/content/types.ts';
import { specialtyOf } from '../../sim/specialty.ts';
import { stepsFrom } from './chart-steps.ts';
import { sourcePlaceName } from './place-names.ts';

export const TREE_MATCH = {
  minQuery: 2,
  exact: 0,
  starts: 1,
  within: 2,
  mentions: 3,
} as const;

const GAPS: RegExp = /[^\p{L}\p{M}\p{N}']+/u;
const PICTURED: RegExp = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

interface Ranked {
  readonly id: string;
  readonly rank: number;
  readonly steps: number;
}

function flat(text: string): string {
  return text.normalize('NFC').toLowerCase().replaceAll('\u2019', "'");
}

function words(text: string): string[] {
  return flat(text).split(GAPS).filter((word: string): boolean => word.length > 0);
}

function namesOf(node: SkillTreeNodeDef): readonly string[] {
  return [node.name, sourcePlaceName(node)];
}

function searchText(content: Content, node: SkillTreeNodeDef): string {
  const path: string = content.chart.paths.find((entry: ChartPath): boolean => entry.id === node.path)?.name ?? '';
  const varied: readonly string[] = node.variants.map((variant: SkillVariant): string => content.skills.get(variant.skill)?.name ?? '');
  const specialty: string = node.specialty === null ? '' : (specialtyOf(content, node.specialty)?.name ?? '');
  const common: string = node.common === null ? '' : content.chart.common.name;
  return flat([...namesOf(node), node.description, path, specialty, common, ...varied].join(' '));
}

function rankOf(node: SkillTreeNodeDef, wanted: readonly string[]): number {
  const asked: string = wanted.join(' ');
  return Math.min(...namesOf(node).map((name: string): number => {
    const told: string = words(name).join(' ');
    if (told === asked) return TREE_MATCH.exact;
    if (told.startsWith(asked)) return TREE_MATCH.starts;
    return wanted.every((word: string): boolean => told.includes(word)) ? TREE_MATCH.within : TREE_MATCH.mentions;
  }));
}

export function matchedPlaces(content: Content, allocated: readonly string[], query: string): readonly string[] | null {
  const wanted: readonly string[] = words(query);
  const typed: string = wanted.join('');
  if (typed.length < TREE_MATCH.minQuery && !PICTURED.test(typed)) return null;
  const steps: ReadonlyMap<string, number> = stepsFrom(content, allocated);
  const found: readonly Ranked[] = content.skillTree.flatMap((node: SkillTreeNodeDef): Ranked[] => {
    const text: string = searchText(content, node);
    if (!wanted.every((word: string): boolean => text.includes(word))) return [];
    return [{ id: node.id, rank: rankOf(node, wanted), steps: steps.get(node.id) ?? Number.MAX_SAFE_INTEGER }];
  });
  return found.toSorted((a: Ranked, b: Ranked): number => (a.rank === b.rank ? a.steps - b.steps : a.rank - b.rank)).map((entry: Ranked): string => entry.id);
}
