import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { BossDef, Content, MonsterDef } from '../content/types.ts';
import { must } from '../../test/support.ts';
import { affinityTaken } from './element.ts';

const shipped: Content = loadContent();

void test('a boss takes less from the element it resists, more from its weakness, and the rest as dealt', (): void => {
  const boss: BossDef = must(must(shipped.monsters.get('first_to_stop'), 'first_to_stop').boss, 'boss');
  assert.equal(affinityTaken(boss, 'storm'), 0.7);
  assert.equal(affinityTaken(boss, 'fire'), 1.3);
  assert.equal(affinityTaken(boss, 'physical'), 1);
  assert.equal(affinityTaken(null, 'storm'), 1);
});

void test('every boss resists one element and is weak to another', (): void => {
  const bosses: readonly MonsterDef[] = [...shipped.monsters.values()].filter((monster: MonsterDef): boolean => monster.boss !== null);
  assert.ok(bosses.length > 0);
  for (const def of bosses) {
    const boss: BossDef = must(def.boss, def.id);
    assert.notEqual(boss.affinity.resists, boss.affinity.weakTo, def.id);
    assert.ok(boss.affinity.resist > 0 && boss.affinity.weakness > 0, def.id);
  }
});
