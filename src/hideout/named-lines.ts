import type { AffixDef, Content } from '../../sim/content/types.ts';
import { isUnidentified } from '../../sim/identify.ts';
import type { ItemInstance, RolledAffix } from '../../sim/world/types.ts';

export const NAMED_LINES = { first: 24, between: 14 } as const;

export interface LineNames {
  readonly pattern: RegExp;
  readonly of: (item: ItemInstance) => ReadonlySet<string>;
}

const LETTER: string = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{N}]';

export function literal(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function labelsOf(affix: AffixDef, source: (path: string, shown: string) => string): readonly string[] {
  return [affix.label, source(`items/affixes/${affix.id}/label`, affix.label)].filter((label: string): boolean => label !== '');
}

export function lineNames(content: Content, source: (path: string, shown: string) => string): LineNames {
  const labels: ReadonlySet<string> = new Set<string>([...content.affixes.values()].flatMap((affix: AffixDef): readonly string[] => labelsOf(affix, source)));
  const words: string = [...labels].toSorted((a: string, b: string): number => b.length - a.length).map(literal).join('|');
  return {
    pattern: new RegExp(`(?<!${LETTER})(?:${words})(?!${LETTER})`, 'giu'),
    of(item: ItemInstance): ReadonlySet<string> {
      if (isUnidentified(item)) return new Set<string>();
      return new Set<string>(item.affixes.flatMap((rolled: RolledAffix): string[] => {
        const affix: AffixDef | undefined = content.affixes.get(rolled.affix);
        return affix === undefined ? [] : labelsOf(affix, source).map((label: string): string => label.toLowerCase());
      }));
    },
  };
}

export function saidLines(after: string, names: LineNames): readonly string[] {
  const said: string[] = [];
  let from: number = 0;
  for (const match of after.matchAll(names.pattern)) {
    if (match.index - from > (said.length === 0 ? NAMED_LINES.first : NAMED_LINES.between)) break;
    said.push(match[0].toLowerCase());
    from = match.index + match[0].length;
  }
  return said;
}
