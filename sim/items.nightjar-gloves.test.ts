import assert from 'node:assert/strict';
import { test } from 'node:test';
import { damageTo, dummy, offset, run, shapeArena, shapeSkill } from '../test/shape-support.ts';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, PowerDef, SkillMod } from './content/types.ts';
import { itemMods } from './items.ts';
import { readItemList } from './save.ts';
import { resolveSkill } from './stats.ts';
import type { ItemInstance } from './world/types.ts';

const content: Content = loadContent();
const GLOVES: ItemInstance = { uid: 7101, base: 'nightjar_gloves', rarity: 'stormtouched', level: 80, affixes: [{ affix: 'stalwart', value: 180 }], ledger: null };

function powerOf(id: string): PowerDef {
  return must(content.itemBases.get(id)?.power, id);
}

function afterRoll(power: PowerDef): readonly SkillMod[] {
  return power.triggers.flatMap((trigger): readonly SkillMod[] => (trigger.effect.type === 'empower' ? trigger.effect.skillMods : []));
}

void test('old Nightjar Gloves load with the numbers and the power they had', (): void => {
  const loaded: readonly (ItemInstance | null)[] = readItemList(content, JSON.parse(JSON.stringify([GLOVES])));
  assert.deepEqual(loaded, [GLOVES]);
  assert.deepEqual(itemMods(content, must(loaded[0], 'gloves')).map((mod) => [mod.stat, mod.op, mod.value]), [['armour', 'add', 362], ['attackSpeed', 'add', 0.11], ['critChance', 'add', 0.06], ['maxLife', 'add', 289], ['maxLife', 'add', 180]]);
  assert.deepEqual(afterRoll(powerOf('nightjar_gloves')).map((mod) => [mod.field, mod.value]), [['projectiles', 2], ['spread', 14]]);
});

for (const [nodes, hits] of [[[], 3], [['hailfall_scatter', 'hailfall_barrage'], 3]] as const) {
  void test(`their two bolts each strike a large enemy on their own with ${nodes.length} Hailfall places`, (): void => {
    const power: PowerDef = powerOf('nightjar_gloves');
    const world = shapeArena(['quarrel']);
    world.player.skills[0] = resolveSkill(world.content, shapeSkill('quarrel'), nodes, [{ ...power, skillMods: afterRoll(power), triggers: [] }]);
    const target = dummy(world, offset(1.4, 0));
    const events = run(world, 0.6, [{ type: 'skill', slot: 0, aim: target.pos, targetId: target.id }]);
    assert.equal(damageTo(events, target.id).length, hits);
  });
}
