import type { Content } from '../../sim/content/types.ts';
import { weaponGroup } from '../../sim/weapons.ts';
import type { ArmedWhere } from '../../sim/world/types.ts';
import { key, t } from '../../sim/text/translate.ts';

export interface ArmedLine {
  readonly title: string;
  readonly subtitle: string | null;
}

const PLACES: Readonly<Record<ArmedWhere | 'unknown', string>> = {
  hand: key('{needs} was laid in your hand'),
  bag: key('{needs} was laid in your bag'),
  ground: key('{needs} was laid at your feet'),
  unknown: key('{needs} was laid for you'),
};

export function armedLine(content: Content, group: string, base: string, where: ArmedWhere | null): ArmedLine {
  const needs: string = weaponGroup(content, group)?.needs ?? t('a weapon');
  const line: string = t(where === null ? PLACES.unknown : PLACES[where], { needs });
  return { title: `${line.charAt(0).toUpperCase()}${line.slice(1)}`, subtitle: content.itemBases.get(base)?.name ?? null };
}
