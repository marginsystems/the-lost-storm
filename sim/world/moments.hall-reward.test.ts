import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { MomentDef, MomentField, WeightedMoment } from '../content/moment-types.ts';
import type { Content } from '../content/types.ts';

const content: Content = loadContent();
const HALL: MomentField = must(must(content.zones.get('hall_of_time'), 'the Hall').moments, 'the storm in the Hall');
const FIND = { perFight: 1, levels: [1, 2, 3, 4, 5, 6, 7] } as const;

interface Fight {
  readonly share: number;
  readonly items: number;
}

function open(entry: WeightedMoment, level: number): boolean {
  return (entry.when ?? []).every((condition): boolean => condition.type !== 'level' || level >= condition.atLeast !== condition.not);
}

function fightOf(entry: WeightedMoment): Fight {
  const def: MomentDef = must(content.moments.defs.get(entry.moment), entry.moment);
  const turns: number = 1 - (1 - def.turnChance) ** def.echoes.filter((echo): boolean => echo.turns).length;
  return { share: entry.weight * turns, items: def.reward.items * def.reward.itemChance };
}

function itemsPerFight(level: number): number {
  const fights: Fight[] = HALL.table.filter((entry: WeightedMoment): boolean => open(entry, level)).map(fightOf);
  const share: number = fights.reduce((sum: number, fight: Fight): number => sum + fight.share, 0);
  return fights.reduce((sum: number, fight: Fight): number => sum + fight.share * fight.items, 0) / share;
}

void test('at every level before the gate opens, the storm fights a hero wins in the Hall leave at least one item each on average', (): void => {
  for (const level of FIND.levels) assert.ok(itemsPerFight(level) >= FIND.perFight, `${itemsPerFight(level).toFixed(2)} items at level ${String(level)}`);
});
