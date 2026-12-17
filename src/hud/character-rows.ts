import type { CharacterSheet, Figure } from '../../sim/character-sheet.ts';
import type { StatId } from '../../sim/content/types.ts';
import { key, t } from '../../sim/text/translate.ts';

export type Source = 'base' | 'gear' | 'tree' | 'total';

export interface SheetRow {
  readonly name: string;
  readonly note: string | null;
  readonly read: (sheet: CharacterSheet, source: Source) => readonly number[];
  readonly format: (values: readonly number[]) => string;
}

const whole = (values: readonly number[]): string => String(Math.round(values[0] ?? 0));
const tenths = (values: readonly number[]): string => (values[0] ?? 0).toFixed(1);
const perSecond = (values: readonly number[]): string => t('{value}/s', { value: tenths(values) });
const percent = (values: readonly number[]): string => t('{value}%', { value: Math.round((values[0] ?? 0) * 100) });
const bonus = (values: readonly number[]): string => t('+{value}', { value: percent(values) });
const percentTenth = (values: readonly number[]): string => t('{value}%', { value: ((values[0] ?? 0) * 100).toFixed(1) });
const range = (values: readonly number[]): string => `${Math.round(values[0] ?? 0)}–${Math.round(values[1] ?? 0)}`;

export function rowNote(row: SheetRow, sheet: CharacterSheet): string | null {
  return row.note === null ? null : t(row.note, { knee: Math.round(sheet.armourKnee * 100), cap: Math.round(sheet.armourCap * 100), scale: Math.round(sheet.armourScale) });
}

function stat(sheet: CharacterSheet, id: StatId, source: Source): number {
  const figure: Figure = sheet.figures[id];
  return source === 'total' ? figure.total : figure[source];
}

function single(name: string, id: StatId, format: SheetRow['format']): SheetRow {
  return { name, note: null, read: (sheet: CharacterSheet, source: Source): readonly number[] => [stat(sheet, id, source)], format };
}

export const DEFENCE_ROWS: readonly SheetRow[] = [
  single(key('Life'), 'maxLife', whole),
  single(key('Mana'), 'maxMana', whole),
  single(key('Life regeneration'), 'lifeRegen', perSecond),
  single(key('Mana regeneration'), 'manaRegen', perSecond),
  single(key('Armour'), 'armour', whole),
  {
    name: key('Hit reduction'),
    note: key('Every hit taken is cut by armour ÷ (armour + S) up to {knee}%, then by a little less for each point past that, never reaching {cap}%. S is {scale} against a foe of your level and rises with the level of the foe.'),
    read: (sheet: CharacterSheet, source: Source): readonly number[] => (source === 'total' ? [sheet.armourReduction] : [0]),
    format: percent,
  },
  {
    name: key('Storm resistance'),
    note: key('Cuts storm hits, up to the cap. Deeper storm tiers take some of it away.'),
    read: (sheet: CharacterSheet, source: Source): readonly number[] => [stat(sheet, 'stormResist', source)],
    format: percent,
  },
  {
    name: key('Frost resistance'),
    note: key('Cuts frost hits, up to the cap. Deeper storm tiers take some of it away.'),
    read: (sheet: CharacterSheet, source: Source): readonly number[] => [stat(sheet, 'frostResist', source)],
    format: percent,
  },
  single(key('Movement speed'), 'moveSpeed', tenths),
];

export const OFFENCE_ROWS: readonly SheetRow[] = [
  {
    name: key('Weapon damage'),
    note: null,
    read: (sheet: CharacterSheet, source: Source): readonly number[] => [stat(sheet, 'damageMin', source), stat(sheet, 'damageMax', source)],
    format: range,
  },
  single(key('Damage bonus'), 'damagePercent', bonus),
  single(key('Attack speed'), 'attackSpeed', percent),
  single(key('Critical chance'), 'critChance', percentTenth),
  single(key('Critical multiplier'), 'critMultiplier', percent),
  single(key('Gold found'), 'goldFind', percent),
];

export const SOURCES: readonly { readonly source: Source; readonly title: string }[] = [
  { source: 'base', title: key('Base') },
  { source: 'gear', title: key('Gear') },
  { source: 'tree', title: key('Skill Tree') },
];
