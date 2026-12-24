import type { DeepVow, VowTier } from './vow-types.ts';
import { statMod } from './parse-mods.ts';
import { powerTrigger } from './parse-powers.ts';
import { triggerProblems } from './power-rules.ts';
import type { Fields } from './read.ts';
import { ContentError, each, fields, positive, share, text } from './read.ts';
import type { Content } from './types.ts';

function deepVow(value: unknown, where: string): DeepVow {
  const source: Fields = fields(value, where);
  return {
    id: text(source, 'id', where),
    name: text(source, 'name', where),
    text: text(source, 'text', where),
    statMods: source['statMods'] === undefined ? [] : each(source['statMods'], `${where}.statMods`, statMod),
    triggers: source['triggers'] === undefined ? [] : each(source['triggers'], `${where}.triggers`, powerTrigger),
    standsUp: source['standsUp'] === undefined ? 0 : share(source, 'standsUp', where),
  };
}

function vowTier(value: unknown, where: string): VowTier {
  const source: Fields = fields(value, where);
  const depth: number = positive(source, 'depth', where);
  if (!Number.isInteger(depth)) throw new ContentError(`${where}.depth`, 'expected a whole number');
  return { id: text(source, 'id', where), depth, choices: each(source['choices'], `${where}.choices`, deepVow) };
}

export function vowTiers(value: unknown, where: string): VowTier[] {
  return value === undefined ? [] : each(value, where, vowTier);
}

export function vowProblems(content: Content): string[] {
  const problems: string[] = [];
  const tiers: readonly VowTier[] = content.runTable.vows ?? [];
  const vows: readonly DeepVow[] = tiers.flatMap((tier: VowTier): readonly DeepVow[] => tier.choices);
  if (new Set<string>(vows.map((vow: DeepVow): string => vow.id)).size !== vows.length) problems.push('run table lists a vow twice');
  tiers.forEach((tier: VowTier, index: number): void => {
    const before: VowTier | undefined = tiers[index - 1];
    if (tier.depth > content.runTable.depths.max) problems.push(`vow tier ${tier.id} opens below the last depth`);
    if (before !== undefined && tier.depth <= before.depth) problems.push(`vow tier ${tier.id} must open deeper than the tier before it`);
    if (tier.choices.length < 2) problems.push(`vow tier ${tier.id} leaves nothing to choose`);
  });
  for (const vow of vows) {
    if (vow.statMods.length === 0 && vow.triggers.length === 0 && vow.standsUp === 0) problems.push(`vow ${vow.id} does nothing`);
    for (const trigger of vow.triggers) problems.push(...triggerProblems(content, `vow ${vow.id}`, trigger));
  }
  return problems;
}
