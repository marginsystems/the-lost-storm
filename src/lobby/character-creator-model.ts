import { APPEARANCE_LIMITS } from '../../sim/appearance.ts';
import type { HeroAppearance } from '../../sim/appearance.ts';
import type { HeroChoice, HeroOption } from './hero-choice.ts';

export type CreatorFrame = 'man' | 'woman';

export interface CreatorDraft {
  readonly frame: CreatorFrame;
  readonly appearance: HeroAppearance;
}

export function creatorFrame(choice: HeroChoice | null, known: boolean): CreatorFrame | null {
  if (known || choice?.kind !== 'choose') return null;
  const ids: ReadonlySet<string> = new Set<string>(choice.options.map((option: HeroOption): string => option.id));
  if (!ids.has('man') || !ids.has('woman')) return null;
  if (choice.chosen === null || choice.chosen === 'man') return 'man';
  return choice.chosen === 'woman' ? 'woman' : null;
}

export function nextHairStyle(value: number, step: -1 | 1): number {
  const count: number = APPEARANCE_LIMITS.hairStyle + 1;
  return (value + step + count) % count;
}
