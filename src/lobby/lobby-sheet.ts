import { characterSheet } from '../../sim/character-sheet.ts';
import type { CharacterSheet, SheetSubject } from '../../sim/character-sheet.ts';
import type { Content } from '../../sim/content/types.ts';
import { DAMAGE_NAME, ladderFigures } from '../../sim/ladder.ts';
import type { LadderSubject } from '../../sim/ladder.ts';
import { DEFENCE_ROWS, OFFENCE_ROWS } from '../hud/character-rows.ts';
import type { SheetRow } from '../hud/character-rows.ts';
import { wholeText } from './lobby-model.ts';
import { key, t } from '../../sim/text/translate.ts';

const EXPERIENCE: string = key('Experience');

export const LOBBY_SHEET = {
  shown: [key('Life'), key('Mana'), key('Armour'), key('Weapon damage'), DAMAGE_NAME, key('Attack speed'), key('Critical chance'), EXPERIENCE],
  secondsPerMinute: 60,
  minutesPerHour: 60,
  percent: 100,
} as const;

export interface LobbyStat {
  readonly name: string;
  readonly value: string;
}

export interface FreshHero {
  readonly kind: 'fresh';
}

export interface KnownHero {
  readonly kind: 'known';
  readonly stats: readonly LobbyStat[];
  readonly played: string | null;
  readonly seen: string;
}

export type LobbyHero = FreshHero | KnownHero;

const ROWS: readonly SheetRow[] = [...DEFENCE_ROWS, ...OFFENCE_ROWS];

export function playedText(seconds: number): string | null {
  if (!Number.isFinite(seconds)) return null;
  const minutes: number = Math.floor(seconds / LOBBY_SHEET.secondsPerMinute);
  if (minutes < 1) return null;
  const hours: number = Math.floor(minutes / LOBBY_SHEET.minutesPerHour);
  const rest: number = minutes % LOBBY_SHEET.minutesPerHour;
  if (hours === 0) return t('{minutes} min', { minutes });
  return rest === 0 ? t('{hours} h', { hours }) : t('{hours} h {minutes} min', { hours, minutes: rest });
}

export type LobbySubject = SheetSubject & LadderSubject;

function experienceText(sheet: CharacterSheet): string {
  if (sheet.atMaxLevel || sheet.xpToNext <= 0) return t('Max level');
  return `${Math.floor(Math.min(1, Math.max(0, sheet.xp / sheet.xpToNext)) * LOBBY_SHEET.percent)}%`;
}

export function lobbyStats(sheet: CharacterSheet, damage: number): LobbyStat[] {
  return LOBBY_SHEET.shown.flatMap((name: string): LobbyStat[] => {
    if (name === DAMAGE_NAME) return [{ name, value: wholeText(damage) }];
    if (name === EXPERIENCE) return [{ name, value: experienceText(sheet) }];
    const row: SheetRow | undefined = ROWS.find((candidate: SheetRow): boolean => candidate.name === name);
    return row === undefined ? [] : [{ name, value: row.format(row.read(sheet, 'total')) }];
  });
}

export function lobbyHero(content: Content, subject: LobbySubject, seen: string, playedSeconds: number): LobbyHero {
  if (subject.level <= 1 && subject.xp <= 0) return { kind: 'fresh' };
  const sheet: CharacterSheet = characterSheet(content, subject, subject.run?.temper);
  return { kind: 'known', stats: lobbyStats(sheet, ladderFigures(content, subject).damage), played: playedText(playedSeconds), seen };
}
