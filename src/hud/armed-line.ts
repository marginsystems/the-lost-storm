import type { Content } from '../../sim/content/types.ts';
import { weaponGroup } from '../../sim/weapons.ts';
import type { ArmedWhere } from '../../sim/world/types.ts';

export interface ArmedLine {
  readonly title: string;
  readonly subtitle: string | null;
}

const PLACES: Readonly<Record<ArmedWhere | 'unknown', string>> = { hand: 'in your hand', bag: 'in your bag', ground: 'at your feet', unknown: 'for you' };

export function armedLine(content: Content, group: string, base: string, where: ArmedWhere | null): ArmedLine {
  const needs: string = weaponGroup(content, group)?.needs ?? 'a weapon';
  return { title: `${needs.charAt(0).toUpperCase()}${needs.slice(1)} was laid ${where === null ? PLACES.unknown : PLACES[where]}`, subtitle: content.itemBases.get(base)?.name ?? null };
}
