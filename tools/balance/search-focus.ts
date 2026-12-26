import { isDeepStrictEqual } from 'node:util';
import { heroWears } from '../../sim/content/item-rules.ts';
import { each, fields, text } from '../../sim/content/read.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { AffixDef, Content, ItemBaseDef, ItemSlot } from '../../sim/content/types.ts';
import { affixValue, emptyEquipment, keepsOwnBase, rarityOf, rollPool } from '../../sim/items.ts';
import { wornPowers, wornVariants, wouldPassLimit } from '../../sim/powers.ts';
import { basicSkill, buildPoints, mustBeLegal, readBuild } from '../../sim/rl/build.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { barChoices, weaponGroupId } from '../../sim/rl/tree-build.ts';
import { readItemList } from '../../sim/save.ts';
import { roundStat } from '../../sim/stat-text.ts';
import { resolveSkillBar } from '../../sim/stats.ts';
import { heldGroup } from '../../sim/weapons.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { SEARCH_BUDGET } from './search-build.ts';
import type { Candidate } from './search-build.ts';

export interface Focus {
  readonly primary: string;
  readonly founders: readonly Candidate[];
}

export function focusKey({ build, gear }: Candidate): string {
  const items = ITEM_SLOTS.map((slot: ItemSlot): string => {
    const item = gear[slot];
    if (item === null) return '';
    const rolls = item.affixes.map((roll): string => JSON.stringify([roll.affix, roll.value, roll.slotVersion])).toSorted();
    return JSON.stringify([item.base, item.rarity, item.level, rolls]);
  });
  return JSON.stringify([build.route, build.skills, items]);
}

export function primaryForm(content: Content, level: number, { build, gear }: Candidate): string | undefined {
  const resolved = resolveSkillBar(content, [basicSkill(content)], build.route, wornPowers(content, gear), wornVariants(content, gear), heldGroup(content, gear), {}, level);
  return resolved[0]?.form;
}

function searchRoll(content: Content, slot: ItemSlot, item: ItemInstance, base: ItemBaseDef): boolean {
  const rarity = rarityOf(content, item);
  if (base.power === null ? rarity.id !== DUEL_KIT.rareRarity : !rarity.powers) return false;
  const pool = rollPool(content, slot, rarity, item.level);
  const available = new Set(pool.map((line: AffixDef): string => line.stat));
  if (item.affixes.length < Math.min(available.size, rarity.affixMin) || item.affixes.length > rarity.affixMax) return false;
  const versioned: boolean = rarity.id === 'rare' && (slot === 'charm' || (slot === 'weapon' && !keepsOwnBase(content, base, item.level)));
  for (const roll of item.affixes) {
    const line = pool.find((entry: AffixDef): boolean => entry.id === roll.affix);
    if (line === undefined || !available.delete(line.stat) || versioned !== (roll.slotVersion === 1)) return false;
    const amount = (raw: number): number => affixValue(line, item.level, rarity.rollScale ?? 1, raw);
    if (!Number.isFinite(roll.value) || roll.value < amount(line.min) || roll.value > amount(line.max)) return false;
    if (roll.value !== line.rollCap && roundStat(line.stat, line.op, roll.value) !== roll.value) return false;
  }
  return true;
}

function savedFounder(content: Content, level: number, value: unknown, where: string): Candidate {
  const row = fields(value, where);
  const build = mustBeLegal(content, DUEL_KIT, readBuild(row['build'], where), where, level);
  if (build.route.length !== buildPoints(content, level)) throw new Error(where + ' has unspent points');
  if (build.skills.length !== Math.min(SEARCH_BUDGET.skills, barChoices(content, build.route, level).length)) throw new Error(where + ' needs a full skill bar');
  const saved = fields(row['gear'], where + '.gear');
  const gear = emptyEquipment();
  const ids = new Set<number>();
  for (const slot of ITEM_SLOTS) {
    const item = readItemList(content, [saved[slot]])[0];
    const base = item && content.itemBases.get(item.base);
    if (!item || item.unidentified || item.pendingTicket !== undefined || !base || base.slot !== slot || base.minLevel > level || !heroWears(content, base)
      || base.dropWeight <= 0 || item.level !== level || ids.has(item.uid) || !isDeepStrictEqual(item, saved[slot])
      || !searchRoll(content, slot, item, base) || wouldPassLimit(content, gear, item)) {
      throw new Error(where + ' has invalid gear in ' + slot);
    }
    if (slot === 'weapon' && weaponGroupId(content, base.id) !== weaponGroupId(content, build.weapon)) {
      throw new Error(where + ' has the wrong weapon group');
    }
    gear[slot] = item;
    ids.add(item.uid);
  }
  if (wornPowers(content, gear).length !== SEARCH_BUDGET.powers) throw new Error(where + ' needs three powered items');
  return { build, gear };
}

export function readFocus(content: Content, level: number, raw: unknown): Focus {
  const row = fields(raw, 'focus');
  const primary = text(row, 'primary', 'focus');
  if (!content.skills.has(primary)) throw new Error('Unknown primary form ' + primary);
  const founders = each(row['founders'], 'focus.founders', (value: unknown, where: string): Candidate => savedFounder(content, level, value, where));
  return { primary, founders };
}
