import type { AffixDef, Content, DropLean, ItemBaseDef, ItemSlot, ItemStat, RarityDef, StatId, StatMod } from './content/types.ts';
import type { RoadLean } from './content/item-types.ts';
import { leanOf, roadAt } from './content/lean-rules.ts';
import { ITEM_SLOTS, ITEM_STATS } from './content/types.ts';
import { linesFor } from './content/item-rules.ts';
import { isUnidentified } from './identify.ts';
import type { Rng } from './rng.ts';
import { pickWeighted } from './rng.ts';
import { describeMod, isRatio, roundStat } from './stat-text.ts';
import { key, t } from './text/translate.ts';
import type { ForgeClear } from './world/run-types.ts';
import type { ForgeTarget } from './content/run-table-types.ts';
import type { Equipment, ItemInstance, RolledAffix } from './world/types.ts';

export interface ItemLine {
  readonly text: string;
  readonly source: 'implicit' | 'affix';
}

const FALLBACK_RARITY: RarityDef = { id: 'unknown', name: key('Unknown'), color: '#9aa3ad', marker: 'none', weight: 0, affixMin: 0, affixMax: 0, powers: false, implicitFloor: false, wornLimit: null };

export function emptyEquipment(): Equipment {
  return { weapon: null, head: null, chest: null, hands: null, legs: null, feet: null, charm: null };
}

export function rarityOf(content: Content, item: ItemInstance): RarityDef {
  return content.rarities.find((rarity: RarityDef): boolean => rarity.id === item.rarity) ?? { ...FALLBACK_RARITY, name: t(FALLBACK_RARITY.name) };
}

export function baseOf(content: Content, item: ItemInstance): ItemBaseDef | null {
  return content.itemBases.get(item.base) ?? null;
}

export function isStoryItem(content: Content, item: ItemInstance): boolean {
  return baseOf(content, item)?.story === true;
}

export function slotOf(content: Content, item: ItemInstance): ItemSlot | null {
  return baseOf(content, item)?.slot ?? null;
}

function ratioImplicitFactor(content: Content, steps: number): number {
  const headroom: number = content.itemScaling.implicitRatioMax - 1;
  if (headroom <= 0 || steps <= 0) return 1;
  const linear: number = content.itemScaling.implicitPerLevel * steps;
  return 1 + (linear * headroom) / (headroom + linear);
}

const PLAIN_PEERS: WeakMap<Content, Map<string, ItemBaseDef | null>> = new WeakMap();

function plainPeer(content: Content, base: ItemBaseDef, level: number): ItemBaseDef | null {
  const known: Map<string, ItemBaseDef | null> = PLAIN_PEERS.get(content) ?? new Map<string, ItemBaseDef | null>();
  PLAIN_PEERS.set(content, known);
  const id: string = `${base.id}@${level}`;
  const held: ItemBaseDef | null | undefined = known.get(id);
  if (held !== undefined) return held;
  let best: ItemBaseDef | null = null;
  for (const candidate of content.itemBases.values()) {
    const peer: boolean = candidate.power === null && candidate.dropWeight > 0 && candidate.slot === base.slot && candidate.weaponKind === base.weaponKind && candidate.minLevel <= level;
    if (peer && (best === null || candidate.minLevel > best.minLevel)) best = candidate;
  }
  known.set(id, best);
  return best;
}

function implicitOf(content: Content, item: ItemInstance): readonly StatMod[] {
  const base: ItemBaseDef | null = baseOf(content, item);
  if (base === null) return [];
  const peer: ItemBaseDef | null = rarityOf(content, item).implicitFloor ? plainPeer(content, base, item.level) : null;
  if (peer === null) return base.implicit;
  const strongest: Map<string, StatMod> = new Map();
  for (const mod of [...base.implicit, ...peer.implicit]) {
    const slot: string = `${mod.stat}:${mod.op}`;
    const held: StatMod | undefined = strongest.get(slot);
    if (held === undefined || mod.value > held.value) strongest.set(slot, mod);
  }
  return [...strongest.values()];
}

export function slotMods(content: Content, slot: ItemSlot, level: number): StatMod[] {
  const middle: number = content.itemScaling.middleLevel;
  const max: number = content.player.xp.maxLevel;
  return (content.itemScaling.slots.get(slot) ?? []).map((line): StatMod => {
    const value: number = level <= middle
      ? line.start + (line.mid - line.start) * (level - 1) / (middle - 1)
      : line.mid + (line.end - line.mid) * (Math.min(max, level) - middle) / (max - middle);
    return { stat: line.stat, op: 'add', value: roundStat(line.stat, 'add', value) };
  }).filter((mod): boolean => mod.value > 0);
}

export function legacyRare(item: ItemInstance, slot: ItemSlot): boolean {
  return (slot === 'weapon' || slot === 'charm') && item.rarity === 'rare' && !item.affixes.some((line): boolean => line.slotVersion === 1);
}

function hitWorth(content: Content, mods: readonly StatMod[]): number {
  const total = (stat: StatId): number => mods.reduce((sum: number, mod: StatMod): number => (mod.stat === stat && mod.op === 'add' ? sum + mod.value : sum), 0);
  return ((total('damageMin') + total('damageMax')) / 2) * (1 + content.itemScaling.heroDamagePercent + total('damagePercent'));
}

export function keepsOwnBase(content: Content, base: ItemBaseDef, level: number): boolean {
  if (base.slot !== 'weapon' || base.power !== null) return false;
  return hitWorth(content, scaledBaseMods(content, base.implicit, level)) > hitWorth(content, slotMods(content, base.slot, level));
}

function implicitMods(content: Content, item: ItemInstance, preview: boolean = false): StatMod[] {
  const base: ItemBaseDef | null = baseOf(content, item);
  if (base !== null && base.slot !== null && base.power === null) {
    const armour: boolean = base.slot !== 'weapon' && base.slot !== 'charm';
    const ownBase: boolean = preview ? keepsOwnBase(content, base, item.level) : legacyRare(item, base.slot);
    if (armour || (item.rarity === 'rare' && !ownBase)) return slotMods(content, base.slot, item.level);
  }
  return scaledBaseMods(content, implicitOf(content, item), item.level);
}

export function scaledBaseMods(content: Content, mods: readonly StatMod[], level: number): StatMod[] {
  const steps: number = level - 1;
  const flatFactor: number = 1 + content.itemScaling.implicitPerLevel * steps;
  const ratioFactor: number = ratioImplicitFactor(content, steps);
  return mods.map((mod: StatMod): StatMod => ({
    stat: mod.stat,
    op: mod.op,
    value: roundStat(mod.stat, mod.op, mod.value * (isRatio(mod.stat, mod.op) ? ratioFactor : flatFactor)),
  }));
}

function affixMods(content: Content, item: ItemInstance): StatMod[] {
  const mods: StatMod[] = [];
  for (const rolled of item.affixes) {
    const affix: AffixDef | undefined = content.affixes.get(rolled.affix);
    if (affix !== undefined) mods.push({ stat: affix.stat, op: affix.op, value: rolled.value });
  }
  return mods;
}

export function itemMods(content: Content, item: ItemInstance): StatMod[] {
  return [...implicitMods(content, item), ...affixMods(content, item)];
}

function orderOf(stat: StatId): number {
  const index: number = ITEM_STATS.findIndex((candidate: ItemStat): boolean => candidate === stat);
  return index === -1 ? ITEM_STATS.length : index;
}

function rolledLines(content: Content, item: ItemInstance): { readonly affix: AffixDef; readonly value: number }[] {
  const lines: { readonly affix: AffixDef; readonly value: number }[] = [];
  for (const rolled of item.affixes) {
    const affix: AffixDef | undefined = content.affixes.get(rolled.affix);
    if (affix !== undefined) lines.push({ affix, value: rolled.value });
  }
  return lines.toSorted((a, b): number => orderOf(a.affix.stat) - orderOf(b.affix.stat));
}

export const SLOT_NAMES: Readonly<Record<ItemSlot, string>> = {
  weapon: key('Weapon'),
  head: key('Headgear'),
  chest: key('Body Armour'),
  hands: key('Gloves'),
  legs: key('Leggings'),
  feet: key('Boots'),
  charm: key('Charm'),
};

export function slotName(slot: ItemSlot): string {
  return t(SLOT_NAMES[slot]);
}

function veiledName(content: Content, item: ItemInstance, def: ItemBaseDef | null): string {
  if (def === null) return item.base;
  if (def.power === null || def.slot === null) return def.name;
  return t('{rarity} {slot}', { rarity: rarityOf(content, item).name, slot: slotName(def.slot) });
}

function namingAffix(content: Content, item: ItemInstance, def: ItemBaseDef | null): AffixDef | undefined {
  return (def?.power ?? null) === null ? rolledLines(content, item)[0]?.affix : undefined;
}

export function itemName(content: Content, item: ItemInstance): string {
  const def: ItemBaseDef | null = baseOf(content, item);
  if (isUnidentified(item)) return veiledName(content, item, def);
  const base: string = def?.name ?? item.base;
  const top: AffixDef | undefined = namingAffix(content, item, def);
  return top === undefined ? base : t('{prefix} {base}', { prefix: top.label, base });
}

export function sourceItemName(content: Content, item: ItemInstance, source: (path: string, shown: string) => string): string {
  const def: ItemBaseDef | null = baseOf(content, item);
  if (def === null || isUnidentified(item)) return itemName(content, item);
  const base: string = source(`items/bases/${def.id}/name`, def.name);
  const top: AffixDef | undefined = namingAffix(content, item, def);
  return top === undefined ? base : `${source(`items/affixes/${top.id}/label`, top.label)} ${base}`;
}

export function itemLines(content: Content, item: ItemInstance, preview: boolean = false): ItemLine[] {
  const lines: ItemLine[] = [];
  if (isUnidentified(item)) return lines;
  const implicit: StatMod[] = implicitMods(content, item, preview);
  const min: StatMod | undefined = implicit.find((mod: StatMod): boolean => mod.stat === 'damageMin' && mod.op === 'add');
  const max: StatMod | undefined = implicit.find((mod: StatMod): boolean => mod.stat === 'damageMax' && mod.op === 'add');
  if (min !== undefined && max !== undefined) lines.push({ text: t('{min}–{max} Damage', { min: min.value, max: max.value }), source: 'implicit' });
  const rest: StatMod[] = implicit.filter((mod: StatMod): boolean => !(min !== undefined && max !== undefined && (mod === min || mod === max)));
  for (const mod of rest.toSorted((a: StatMod, b: StatMod): number => orderOf(a.stat) - orderOf(b.stat))) lines.push({ text: describeMod(mod), source: 'implicit' });
  for (const line of rolledLines(content, item)) lines.push({ text: describeMod({ stat: line.affix.stat, op: line.affix.op, value: line.value }), source: 'affix' });
  return lines;
}

export function unlockedAffixes(content: Content, slot: ItemSlot, level: number, restore: boolean = false): AffixDef[] {
  const best: Map<string, AffixDef> = new Map<string, AffixDef>();
  for (const affix of linesFor(content, slot)) {
    if (affix.minLevel > level || (restore && affix.legacyPerLevel === null)) continue;
    const id: string = `${affix.stat}:${affix.op}`;
    const prev: AffixDef | undefined = best.get(id);
    if (prev === undefined || affix.minLevel > prev.minLevel) best.set(id, affix);
  }
  return [...best.values()];
}

export function affixValue(affix: AffixDef, level: number, strength: number, raw: number): number {
  const scale: number = (1 + affix.perLevel * (level - 1)) * strength;
  return Math.min(affix.rollCap ?? Infinity, roundStat(affix.stat, affix.op, raw * scale));
}

export function rollPool(content: Content, slot: ItemSlot, rarity: RarityDef, level: number): AffixDef[] {
  const available: AffixDef[] = unlockedAffixes(content, slot, level);
  if (rarity.id !== 'rare') return available;
  return available.filter((line): boolean => {
    if (line.stat === 'moveSpeed') return slot === 'feet';
    if (line.stat === 'attackSpeed') return slot === 'hands' || slot === 'charm';
    return true;
  });
}

function rollAffixes(content: Content, rng: Rng, base: ItemBaseDef, rarity: RarityDef, level: number, strength: number = 1, signature?: ItemStat, restore: boolean = false): RolledAffix[] {
  const pool: AffixDef[] = base.slot === null ? [] : restore ? unlockedAffixes(content, base.slot, level, true) : rollPool(content, base.slot, rarity, level);
  const versioned: boolean = !restore && rarity.id === 'rare' && (base.slot === 'charm' || (base.slot === 'weapon' && !keepsOwnBase(content, base, level)));
  const wanted: number = rng.int(rarity.affixMin, rarity.affixMax);
  const rolled: RolledAffix[] = [];
  while (rolled.length < wanted && pool.length > 0) {
    const forced: number = rolled.length === 0 && signature !== undefined ? pool.findIndex((entry: AffixDef): boolean => entry.stat === signature) : -1;
    const index: number = forced < 0 ? rng.int(0, pool.length - 1) : forced;
    const affix: AffixDef | undefined = pool[index];
    if (affix === undefined) break;
    const raw: number = rng.range(affix.min, affix.max);
    const value: number = restore
      ? roundStat(affix.stat, affix.op, raw * (1 + (affix.legacyPerLevel ?? affix.perLevel) * (level - 1)))
      : affixValue(affix, level, strength, raw);
    rolled.push({ ...(versioned ? { slotVersion: 1 } : {}), affix: affix.id, value });
    for (let at: number = pool.length - 1; at >= 0; at -= 1) {
      if (pool[at]?.stat === affix.stat) pool.splice(at, 1);
    }
  }
  return rolled;
}

function droppable(level: number, powered: boolean): (base: ItemBaseDef) => boolean {
  return (base: ItemBaseDef): boolean => base.minLevel <= level && base.dropWeight > 0 && (base.power !== null) === powered;
}

function favoured(content: Content, base: ItemBaseDef, lean: DropLean): boolean {
  if (base.power !== null && lean.families.includes(base.power.family)) return true;
  if (base.slot !== null && lean.slots.includes(base.slot)) return true;
  const kind: string | null = base.weaponKind;
  return kind !== null && content.chart.weaponGroups.some((group): boolean => lean.weapons.includes(group.id) && group.kinds.some((held: string): boolean => held === kind));
}

export function boostedLean(lean: DropLean, boost: number): DropLean {
  if (boost === 1) return lean;
  return { ...lean, share: lean.share > 1 ? lean.share * boost : lean.share, legendary: lean.legendary > 1 ? lean.legendary * boost : lean.legendary };
}

function leanFor(content: Content, zone: string | null, boost: number): DropLean | null {
  const lean: DropLean | null = leanOf(content, zone);
  return lean === null ? null : boostedLean(lean, boost);
}

export function leanedWeight(content: Content, base: ItemBaseDef, lean: DropLean | null): number {
  return lean !== null && favoured(content, base, lean) ? base.dropWeight * lean.share : base.dropWeight;
}

function pickBase(content: Content, rng: Rng, bases: readonly ItemBaseDef[], lean: DropLean | null): ItemBaseDef | null {
  return pickWeighted(rng, bases.map((base: ItemBaseDef): { weight: number; base: ItemBaseDef } => ({ weight: leanedWeight(content, base, lean), base })))?.base ?? null;
}

export function leanedRarities(rarities: readonly RarityDef[], lean: DropLean | null, legendaryWeight: number = 1): readonly RarityDef[] {
  const factor: number = (lean?.legendary ?? 1) * legendaryWeight;
  if (factor === 1) return rarities;
  return rarities.map((rarity: RarityDef): RarityDef => (rarity.powers ? { ...rarity, weight: rarity.weight * factor } : rarity));
}

export function roadRarities(content: Content, rarities: readonly RarityDef[], road: RoadLean | null): readonly RarityDef[] {
  if (road === null) return rarities;
  const floor: number = rarityRank(content, road.floor);
  return rarities.map((rarity: RarityDef): RarityDef => (rarityRank(content, rarity.id) >= floor ? { ...rarity, weight: rarity.weight * road.share } : rarity));
}

function pickRarity(content: Content, rng: Rng, from: readonly RarityDef[], lean: DropLean | null, level: number, legendaryWeight: number = 1): RarityDef | null {
  const picked: RarityDef | null = pickWeighted(rng, roadRarities(content, leanedRarities(from, lean, legendaryWeight), roadAt(lean, level)));
  return picked === null ? null : (content.rarities.find((rarity: RarityDef): boolean => rarity.id === picked.id) ?? null);
}

function plainRarity(content: Content): RarityDef | null {
  return content.rarities.findLast((rarity: RarityDef): boolean => !rarity.powers) ?? null;
}

function poweredRarity(content: Content): RarityDef | null {
  return content.rarities.find((rarity: RarityDef): boolean => rarity.powers) ?? null;
}

interface Pick {
  readonly base: ItemBaseDef;
  readonly rarity: RarityDef;
}

function settle(content: Content, rng: Rng, level: number, base: ItemBaseDef, rarity: RarityDef, forced: boolean, lean: DropLean | null): Pick | null {
  if (base.power !== null) {
    const powered: RarityDef | null = poweredRarity(content);
    return powered === null ? null : { base, rarity: powered };
  }
  if (!rarity.powers) return { base, rarity };
  const named: ItemBaseDef | null = forced ? null : pickBase(content, rng, [...content.itemBases.values()].filter(droppable(level, true)), lean);
  if (named !== null) return { base: named, rarity };
  const plain: RarityDef | null = plainRarity(content);
  return plain === null ? null : { base, rarity: plain };
}

export function raritiesFrom(content: Content, floor: string): readonly RarityDef[] {
  const start: number = content.rarities.findIndex((candidate: RarityDef): boolean => candidate.id === floor);
  return start < 0 ? content.rarities : content.rarities.slice(start);
}

export function generateAtLeast(content: Content, rng: Rng, uid: number, level: number, forcedBase: string | null, floor: string, zone: string | null = null, boost: number = 1, legendaryWeight: number = 1): ItemInstance | null {
  const lean: DropLean | null = leanFor(content, zone, boost);
  const rarity: RarityDef | null = pickRarity(content, rng, raritiesFrom(content, floor), lean, level, legendaryWeight);
  return rarity === null ? null : generateItem(content, rng, uid, level, forcedBase, rarity.id, zone, boost, legendaryWeight);
}

export function generateItem(content: Content, rng: Rng, uid: number, requestedLevel: number, forcedBase: string | null, forcedRarity: string | null, zone: string | null = null, boost: number = 1, legendaryWeight: number = 1, origin: 'drop' | 'restore' = 'drop'): ItemInstance | null {
  const level: number = origin === 'restore' ? requestedLevel : Math.min(requestedLevel, content.player.xp.maxLevel);
  const lean: DropLean | null = leanFor(content, zone, boost);
  const pickedBase: ItemBaseDef | null = pickBase(content, rng, [...content.itemBases.values()].filter(droppable(level, false)), lean);
  const base: ItemBaseDef | null = forcedBase === null ? pickedBase : (content.itemBases.get(forcedBase) ?? null);
  const rarity: RarityDef | null = forcedRarity === null ? pickRarity(content, rng, content.rarities, lean, level, legendaryWeight) : (content.rarities.find((candidate: RarityDef): boolean => candidate.id === forcedRarity) ?? null);
  if (base === null || rarity === null) return null;
  const pick: Pick | null = settle(content, rng, level, base, rarity, forcedBase !== null, lean);
  if (pick === null) return null;
  return { uid, base: pick.base.id, rarity: pick.rarity.id, level, affixes: rollAffixes(content, rng, pick.base, pick.rarity, level, origin === 'restore' ? 1 : pick.rarity.rollScale ?? 1, undefined, origin === 'restore'), ledger: null };
}

export function forgeTarget(content: Content, zone: string, number: number): ForgeTarget | null {
  const index: number = content.runTable.levels.indexOf(zone);
  const targets: readonly ForgeTarget[] = content.runTable.forge.targets;
  return index < 0 ? null : targets[(index + number - 1) % targets.length] ?? null;
}

export function forgeSignature(content: Content, clear: ForgeClear): boolean {
  return clear.number % content.runTable.forge.guarantee === 0 || (clear.total > 0 && clear.standing === clear.total);
}

function forgeItem(content: Content, rng: Rng, uid: number, requestedLevel: number, clear: ForgeClear): ItemInstance | null {
  const level: number = Math.min(requestedLevel, content.player.xp.maxLevel);
  const target: ForgeTarget | null = forgeTarget(content, clear.zone, clear.number);
  const rarity: RarityDef | undefined = content.rarities.find((entry: RarityDef): boolean => entry.id === content.runTable.forge.rarity);
  if (target === null || rarity === undefined) return null;
  const bases: ItemBaseDef[] = [...content.itemBases.values()].filter(droppable(level, false)).filter((base: ItemBaseDef): boolean => base.slot === target.slot);
  const best: number = Math.max(...bases.map((base: ItemBaseDef): number => base.minLevel));
  const base: ItemBaseDef | null = pickBase(content, rng, bases.filter((entry: ItemBaseDef): boolean => entry.minLevel === best), null);
  if (base === null) return null;
  return { uid, base: base.id, rarity: rarity.id, level, affixes: rollAffixes(content, rng, base, rarity, level, rarity.rollScale ?? 1, forgeSignature(content, clear) ? target.stat : undefined), ledger: null };
}

export interface ItemPlan {
  readonly forge?: ForgeClear;
  readonly base: string | null;
  readonly rarity: string | null;
  readonly floor: string | null;
  readonly zone: string | null;
}

export function rollLeaned(content: Content, rng: Rng, uid: number, level: number, plan: ItemPlan, boost: number, legendaryWeight: number = 1): ItemInstance | null {
  if (plan.forge !== undefined) return forgeItem(content, rng, uid, level, plan.forge);
  if (plan.rarity === null && plan.floor !== null) return generateAtLeast(content, rng, uid, level, plan.base, plan.floor, plan.zone, boost, legendaryWeight);
  return generateItem(content, rng, uid, level, plan.base, plan.rarity, plan.zone, boost, legendaryWeight);
}

export function rollItem(content: Content, rng: Rng, uid: number, level: number, plan: ItemPlan): ItemInstance | null {
  return rollLeaned(content, rng, uid, level, plan, 1);
}

export function rarityRank(content: Content, rarityId: string): number {
  return content.rarities.findIndex((rarity: RarityDef): boolean => rarity.id === rarityId);
}

function itemCategoryOrder(content: Content, item: ItemInstance): number {
  const base: ItemBaseDef | null = baseOf(content, item);
  if (base === null) return ITEM_SLOTS.length + 2;
  if (base.slot !== null) {
    const slotIndex: number = ITEM_SLOTS.indexOf(base.slot);
    if (slotIndex >= 0) return slotIndex;
  }
  if (base.story) return ITEM_SLOTS.length + 1;
  if (base.use !== null) return ITEM_SLOTS.length;
  return ITEM_SLOTS.length + 2;
}

export function compareItems(content: Content, first: ItemInstance, second: ItemInstance): number {
  const rankDiff: number = rarityRank(content, second.rarity) - rarityRank(content, first.rarity);
  if (rankDiff !== 0) return rankDiff;
  const categoryDiff: number = itemCategoryOrder(content, first) - itemCategoryOrder(content, second);
  if (categoryDiff !== 0) return categoryDiff;
  const levelDiff: number = second.level - first.level;
  if (levelDiff !== 0) return levelDiff;
  const firstName: string = baseOf(content, first)?.name ?? first.base;
  const secondName: string = baseOf(content, second)?.name ?? second.base;
  if (firstName !== secondName) return firstName < secondName ? -1 : 1;
  return first.uid - second.uid;
}

export function sortItemSlots(content: Content, slots: readonly (ItemInstance | null)[]): (ItemInstance | null)[] {
  const filled: ItemInstance[] = slots.filter((item: ItemInstance | null): item is ItemInstance => item !== null).toSorted((a: ItemInstance, b: ItemInstance): number => compareItems(content, a, b));
  const result: (ItemInstance | null)[] = Array.from({ length: slots.length }, (_: unknown, index: number): ItemInstance | null => filled[index] ?? null);
  return result;
}
