import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { generateItem } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import type { Rng } from '../../sim/rng.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { ranges } from './rolls.ts';
import type { RollRange } from './rolls.ts';

void test('fresh gear rolls stay inside the displayed ranges at tier boundaries', (): void => {
  const content: Content = loadContent();
  const rng: Rng = createRng(81);
  for (const base of content.itemBases.values()) {
    if (base.slot === null) continue;
    for (const rarity of content.rarities) {
      if (rarity.powers !== (base.power !== null)) continue;
      for (const level of [base.minLevel, 30, 31, content.player.xp.maxLevel]) {
        if (base.minLevel > level) continue;
        const pool: RollRange[] = ranges(content, base.slot, rarity, level);
        const item: ItemInstance = must(generateItem(content, rng, 1, level, base.id, rarity.id), base.id);
        for (const roll of item.affixes) {
          const range: RollRange = must(pool.find((row): boolean => row.affix.id === roll.affix), roll.affix);
          assert.ok(range.low <= roll.value && roll.value <= range.high);
        }
      }
    }
  }
});

void test('each elemental roll rises to 35 percent on new level 80 rares', (): void => {
  const content: Content = loadContent();
  const rare = must(content.rarities.find((entry): boolean => entry.id === 'rare'), 'rare');
  const resistances = (level: number): RollRange[] => ranges(content, 'head', rare, level).filter((row): boolean => row.affix.stat.endsWith('Resist'));
  assert.deepEqual(resistances(80).map((row): number => row.high), [0.35, 0.35, 0.35, 0.35]);
  assert.ok(resistances(60).every((row): boolean => row.high < 0.35));
});
