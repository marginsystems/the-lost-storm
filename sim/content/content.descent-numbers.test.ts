import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import type { MonsterModDef } from './combat-types.ts';
import { loadContent } from './content.ts';
import type { RunCondition } from './run-table-types.ts';
import type { Content } from './types.ts';

const CONTENT: Content = loadContent();
const conditions: readonly RunCondition[] = CONTENT.runTable.conditions;

interface Claim {
  readonly said: RegExp;
  readonly held: (mod: MonsterModDef) => number;
}

const CLAIMS: readonly Claim[] = [
  { said: /(\d+)% faster/, held: (mod: MonsterModDef): number => mod.speedScale - 1 },
  { said: /(\d+)% more life/, held: (mod: MonsterModDef): number => mod.lifeScale - 1 },
  { said: /(\d+)% (?:more damage|harder)/, held: (mod: MonsterModDef): number => mod.damageScale - 1 },
  { said: /stagger it for (\d+)% less time/, held: (mod: MonsterModDef): number => 1 - mod.staggerScale },
];

void test('a Descent condition names the same numbers its monsters carry', (): void => {
  let checked: number = 0;
  for (const condition of conditions) {
    const id: string | undefined = condition.shape.mods[0];
    if (id === undefined) continue;
    const mod: MonsterModDef = must(CONTENT.monsterMods.get(id), id);
    for (const claim of CLAIMS) {
      const said: string | undefined = claim.said.exec(condition.text)?.[1];
      if (said === undefined) continue;
      assert.equal(Number(said), Math.round(claim.held(mod) * 100), `${condition.id}: ${condition.text}`);
      checked += 1;
    }
  }
  assert.equal(checked, 5);
});
