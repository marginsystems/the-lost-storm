import type { Fields } from './read.ts';
import { ContentError, each, fields, positive, text } from './read.ts';
import type { CompanionKind, RunCompanions } from './run-table-types.ts';
import type { Content, MonsterDef } from './types.ts';

function companionKind(value: unknown, where: string): CompanionKind {
  const source: Fields = fields(value, where);
  const together: number = positive(source, 'together', where);
  if (!Number.isInteger(together)) throw new ContentError(`${where}.together`, 'expected a whole number');
  return { monster: text(source, 'monster', where), together, weight: positive(source, 'weight', where) };
}

function groundCompanions(value: unknown, where: string): RunCompanions {
  const source: Fields = fields(value, where);
  return { ground: text(source, 'ground', where), monsters: each(source['monsters'], `${where}.monsters`, companionKind) };
}

export function companions(value: unknown, where: string): readonly RunCompanions[] {
  return value === undefined ? [] : each(value, where, groundCompanions);
}

function walksPlain(monster: MonsterDef | undefined): boolean {
  return monster !== undefined && monster.boss === null && monster.summon === null && monster.guard === null && monster.behaviour.type !== 'fixed';
}

export function companionProblems(content: Content, need: (ok: boolean, problem: string) => void): void {
  const listed: readonly RunCompanions[] = content.runTable.companions ?? [];
  need(new Set<string>(listed.map((entry: RunCompanions): string => entry.ground)).size === listed.length, 'run table lists the companions of a ground twice');
  for (const entry of listed) {
    const owner: string = `the companions of ${entry.ground}`;
    need(content.runTable.levels.includes(entry.ground), `${owner} walk a ground the Descent never uses`);
    need(new Set<string>(entry.monsters.map((kind: CompanionKind): string => kind.monster)).size === entry.monsters.length, `${owner} list a monster twice`);
    for (const kind of entry.monsters) need(walksPlain(content.monsters.get(kind.monster)), `${owner} name ${kind.monster}, which is not a plain monster without a shield`);
  }
}
