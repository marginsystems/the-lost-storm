import { ITEM_SLOTS } from '../../../sim/content/types.ts';
import type { ItemBaseDef, ItemSlot, RarityDef, StatMod } from '../../../sim/content/types.ts';
import { keepsOwnBase, slotMods, slotName } from '../../../sim/items.ts';
import { describeMod, statLabel } from '../../../sim/stat-text.ts';
import { ranges } from '../../../src/armory/rolls.ts';
import type { RollRange } from '../../../src/armory/rolls.ts';
import type { GuideData } from '../data.ts';
import { capPercent, statAmount } from '../facts.ts';
import { esc, link, para, percent, section, table } from '../html.ts';

const LEVELS = { compare: 60 } as const;
const PICKS: Readonly<Record<ItemSlot, string>> = {
  weapon: 'Choose the skill and weapon family first. For weapon hits, look for maximum damage, damage and critical damage.',
  head: 'Headgear and gloves already give critical chance. Check Character before adding a critical chance roll. Try critical damage once your critical chance is capped.',
  chest: 'Look for percentage life and armour if you already have strong flat bonuses. Damage rolls compete with life and resistances.',
  hands: 'For fast attacks, aim for attack speed, damage and critical damage. Swap speed for defence if already capped.',
  legs: 'Try percentage life, armour and the resistance you lack. Maximum damage raises the top of your weapon range.',
  feet: 'Movement speed is optional. For a sturdier pair, take life, armour and resistances instead.',
  charm: 'For weapon attacks, pair attack speed with damage and critical stats. Mana regeneration helps if you run dry.',
};

function interval(row: RollRange): string {
  const { stat, op } = row.affix;
  return statAmount(stat, op, row.low) + '–' + statAmount(stat, op, row.high);
}

function slotTable(data: GuideData, slot: ItemSlot, rarity: RarityDef): string {
  const { content } = data;
  const max: number = content.player.xp.maxLevel;
  const low: RollRange[] = ranges(content, slot, rarity, LEVELS.compare);
  const rows: string[][] = ranges(content, slot, rarity, max).map((row): string[] => {
    const previous: RollRange | undefined = low.find((line): boolean => line.affix.stat === row.affix.stat && line.affix.op === row.affix.op);
    const label: string = (row.affix.op === 'percent' ? '% ' : '') + statLabel(row.affix.stat);
    return [esc(label), previous === undefined ? '—' : interval(previous), interval(row)];
  });
  const builtIn = (level: number): string => slotMods(content, slot, level).map((mod: StatMod): string => esc(describeMod(mod))).join(' · ');
  const drops: readonly ItemBaseDef[] = [...content.itemBases.values()].filter((base): boolean => base.slot === slot && base.power === null && base.dropWeight > 0);
  const shared = (level: number): string => (drops.some((base): boolean => keepsOwnBase(content, base, level)) ? 'Shared built-in stats at ' : 'Built in at ') + level;
  const named = (base: ItemBaseDef): string => link(`/armory/?base=${base.id}&level=${max}&rarity=${rarity.id}`, esc(base.name));
  const own: readonly ItemBaseDef[] = drops.filter((base): boolean => keepsOwnBase(content, base, max));
  return section('rare-' + slot, slotName(slot), [
    para(PICKS[slot], `<b>${shared(LEVELS.compare)}</b> · ${builtIn(LEVELS.compare)}`, `<b>${shared(max)}</b> · ${builtIn(max)}`),
    table({ head: ['Random roll', 'Level ' + LEVELS.compare, 'Level ' + max], rows }),
    ...(own.length === 0 ? [] : [para(`Keep their own, stronger built-in stats at ${max} · ` + own.map(named).join(' · '))]),
    para('Find these drops in the Armory · ' + drops.map(named).join(' · ')),
  ].join('\n'));
}

export function rareGear(data: GuideData): string {
  const rarity: RarityDef | undefined = data.content.rarities.find((r): boolean => r.id === 'rare');
  if (rarity === undefined) return '';
  const { resistance, xp } = data.content.player;
  return section('rare-gear', 'Endgame rare gear', para(
    ITEM_SLOTS.map((slot): string => link('#rare-' + slot, esc(slotName(slot)))).join(' · '),
    `Equipment stops at level ${xp.maxLevel}. Yellow items share built-in stats by slot and item level, except a weapon whose plain version hits harder: it keeps the plain version's own stats. Weapon families still change skills. Legendary powers have their own rules. Older rare weapons and charms keep their original base bonuses. Older rolled lines stay on your gear.`,
    `Each new rare rolls ${rarity.affixMin} to ${rarity.affixMax} different stats. Flat and percentage rolls for the same stat are alternatives. Higher levels raise the range, but a great lower-level roll can beat a low roll at the cap.`,
    `Attack speed starts at 100% and stops at ${capPercent(data, 'attackSpeed')}. Only gloves and charms can roll it on new rares. Only boots can roll movement speed. Compare your effective speed in Character. Extra speed above the cap gives no benefit. Critical chance stops at ${capPercent(data, 'critChance')}.`,
    `From item level ${LEVELS.compare}, helmets, body armour and leggings can roll damage, critical strike damage and maximum damage. The tables below show the ranges for new drops. Each resistance roll stops at 35%. Older items keep their original rolls, even above the new limits.`,
    `Storm, frost, fire and shadow resistance each cap at ${percent(resistance.cap)} after a ${percent(resistance.tierPenalty)} penalty per storm tier. Aim for ${percent(resistance.cap + resistance.tierPenalty)} before the tier 1 penalty and ${percent(resistance.cap + resistance.tierPenalty * 2)} before tier 2. Check each separately. Character shows your total after the zone penalty alongside the cap. Hover for the breakdown.`,
  )) + ITEM_SLOTS.map((slot): string => slotTable(data, slot, rarity)).join('\n');
}
