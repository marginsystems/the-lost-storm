import type { Fields } from './read.ts';
import { ContentError, fields, positive, share } from './read.ts';
import type { StairDef } from './run-table-types.ts';
import type { Content } from './types.ts';

function whole(source: Fields, key: string, where: string): number {
  const value: number = positive(source, key, where);
  if (!Number.isInteger(value)) throw new ContentError(`${where}.${key}`, 'expected a whole number');
  return value;
}

export function stairRules(value: unknown, where: string): StairDef {
  const source: Fields = fields(value, where);
  return {
    goldShare: share(source, 'goldShare', where),
    items: whole(source, 'items', where),
    itemsMore: whole(source, 'itemsMore', where),
    mostSteps: whole(source, 'mostSteps', where),
    mostItems: whole(source, 'mostItems', where),
    deepFrom: whole(source, 'deepFrom', where),
    deepTimes: whole(source, 'deepTimes', where),
  };
}

export function stairProblems(content: Content, need: (ok: boolean, problem: string) => void): void {
  const stair: StairDef | undefined = content.runTable.stair;
  if (stair === undefined) return;
  need(stair.deepFrom <= content.runTable.depths.max, 'the long stair counts deep Wardens from below the last depth');
  need(stair.mostItems >= (stair.items + stair.itemsMore * (stair.mostSteps - 1)) * stair.deepTimes, 'the long stair cannot hold the items of its richest Warden');
  need(content.runTable.levels.length > 1, 'the long stair has no other ground to lead to');
}
