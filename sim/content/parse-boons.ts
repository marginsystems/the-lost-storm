import { conditions } from './parse-conditions.ts';
import { statMod } from './parse-mods.ts';
import type { Fields } from './read.ts';
import { ContentError, each, fields, positive, text } from './read.ts';
import { conditionProblems } from './road.ts';
import type { Condition, Content, FlagCondition, PlayerBoonDef, StatMod } from './types.ts';

function flagOnly(list: readonly Condition[], where: string): FlagCondition[] {
  if (list.length === 0) throw new ContentError(where, 'a player boon needs at least one flag condition');
  const flags: FlagCondition[] = [];
  for (const entry of list) {
    if (entry.type !== 'flag') throw new ContentError(where, `player boons only support flag conditions, got ${entry.type}`);
    flags.push(entry);
  }
  return flags;
}

function playerBoon(value: unknown, where: string): PlayerBoonDef {
  const source: Fields = fields(value, where);
  const when: FlagCondition[] = flagOnly(conditions(source, 'when', where), `${where}.when`);
  const statMods: StatMod[] = source['statMods'] === undefined ? [] : each(source['statMods'], `${where}.statMods`, statMod);
  const legendaryWeight: number = source['legendaryWeight'] === undefined ? 1 : positive(source, 'legendaryWeight', where);
  if (legendaryWeight < 1) throw new ContentError(`${where}.legendaryWeight`, 'expected a multiplier of 1 or more');
  if (statMods.length === 0 && legendaryWeight === 1) throw new ContentError(where, 'a player boon needs statMods or a legendaryWeight above 1');
  return { id: text(source, 'id', where), name: text(source, 'name', where), when, statMods, legendaryWeight };
}

export function playerBoons(value: unknown, where: string): PlayerBoonDef[] {
  return value === undefined ? [] : each(value, where, playerBoon);
}

export function boonProblems(content: Content, flagNames: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  const boons: readonly PlayerBoonDef[] = content.player.boons;
  if (new Set<string>(boons.map((boon: PlayerBoonDef): string => boon.id)).size !== boons.length) problems.push('player has duplicate boon ids');
  for (const boon of boons) problems.push(...conditionProblems(content, flagNames, `player boon ${boon.id}`, boon.when));
  return problems;
}
