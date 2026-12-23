import type { DepthLaw, RunCondition, RunReward, TemperPillar, TemperPillarDef, WardenKind } from '../../sim/content/run-table-types.ts';
import type { Content, DropLean, MonsterDef, StatMod, ZoneDef } from '../../sim/content/types.ts';
import { leanOf } from '../../sim/content/lean-rules.ts';
import { forgeOpen } from '../../sim/world/clockforge.ts';
import { slotName } from '../../sim/items.ts';
import { describeMod } from '../../sim/stat-text.ts';
import { heldByLaw, lawAt, openPins } from '../../sim/world/depth-law.ts';
import { wardenKind } from '../../sim/world/warden-kind.ts';
import { affinityLine } from './boss-bar.ts';
import { pinPrices, reachedLevels, runPrice } from '../../sim/world/run-table.ts';
import { levelKinds, pickChoices, pickName } from '../../sim/world/run-picks.ts';
import type { PickChoice } from '../../sim/world/run-picks.ts';
import { LADDER, paceTarget, clampDepth, clashIn, conditionFrom, dangerOf, depthLevel, depthPressure, leanBoostOf, maxUnlockedDepth, pinned, setupReward, tooEarly } from '../../sim/world/run-state.ts';
import type { PinnedCondition } from '../../sim/world/run-state.ts';
import { availableMarks, earnedMarks, spentMarks } from '../../sim/world/run-temper.ts';
import type { RunPin, RunSetup } from '../../sim/world/run-types.ts';
import type { Command, World } from '../../sim/world/types.ts';
import { goldShortText, isShort } from './gold-short.ts';
import { key, listText, t, tn } from '../../sim/text/translate.ts';

export type ConditionCategory = 'all' | 'packs' | 'traits' | 'spoils';

export type PresetId = 'plain' | 'swarm' | 'trial' | 'spoils';

export interface TablePick {
  readonly zone: string | null;
  readonly depth: number;
  readonly pins: readonly RunPin[];
}

export interface LevelRow {
  readonly id: string;
  readonly name: string;
  readonly range: string;
  readonly holds: string;
  readonly lean: string;
  readonly chosen: boolean;
}

export interface GroundFloorChip {
  readonly id: string;
  readonly label: string;
  readonly reached: boolean;
  readonly chosen: boolean;
}

export interface GroundChainCard {
  readonly id: string;
  readonly name: string;
  readonly lean: string;
  readonly chosen: boolean;
  readonly reached: boolean;
  readonly floors: readonly GroundFloorChip[];
}

export interface ActTabGroup {
  readonly id: string;
  readonly title: string;
  readonly chains: readonly GroundChainCard[];
  readonly reachedCount: number;
  readonly hasChosen: boolean;
}

export interface KindChip {
  readonly id: string;
  readonly name: string;
  readonly chosen: boolean;
}

export interface ConditionRow {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly category: Exclude<ConditionCategory, 'all'>;
  readonly price: number;
  readonly reward: string;
  readonly danger: string;
  readonly pinned: boolean;
  readonly open: boolean;
  readonly kinds: readonly KindChip[];
}

export interface PresetChip {
  readonly id: PresetId;
  readonly name: string;
  readonly note: string;
  readonly active: boolean;
}

export interface DepthView {
  readonly depth: number;
  readonly roman: string;
  readonly level: number;
  readonly maxUnlocked: number;
  readonly maxDepth: number;
  readonly canLower: boolean;
  readonly canRaise: boolean;
  readonly scaling: string;
  readonly gains: string;
  readonly nextHint: string;
  readonly warden: string;
  readonly law: string;
}

export interface TemperPillarRow {
  readonly id: TemperPillar;
  readonly name: string;
  readonly rank: number;
  readonly max: number;
  readonly current: string;
  readonly next: string;
  readonly canAdd: boolean;
  readonly canRemove: boolean;
}

export interface TemperView {
  readonly earned: number;
  readonly spent: number;
  readonly available: number;
  readonly maxMarks: number;
  readonly bestDepth: number;
  readonly clears: number;
  readonly canReset: boolean;
  readonly pillars: readonly TemperPillarRow[];
}

export interface TableAction {
  readonly command: Command | null;
  readonly label: string;
  readonly note: string;
  readonly short: boolean;
}

export interface TableView {
  readonly minLevel: number;
  readonly playerLevel: number;
  readonly locked: boolean;
  readonly lockBanner: string | null;
  readonly summary: string;
  readonly destination: string;
  readonly depth: DepthView;
  readonly acts: readonly ActTabGroup[];
  readonly levels: readonly LevelRow[];
  readonly presets: readonly PresetChip[];
  readonly conditions: readonly ConditionRow[];
  readonly pinsUsed: number;
  readonly maxPins: number;
  readonly pinsLeft: number;
  readonly price: number;
  readonly danger: string;
  readonly reward: string;
  readonly setOut: TableAction;
  readonly again: TableAction;
  readonly temper: TemperView;
}

const TABLE_WORDS = {
  noLevels: key('Reach a dungeon waypoint first'),
  nothingHere: key('Nothing to pick on this ground'),
  plain: key('Plain trial · 0 gold'),
  noLast: key('No prior descent yet'),
  lastGone: key('That ground cannot be reached'),
} as const;

const ROMAN: readonly string[] = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const PRESET_DEFS: readonly { readonly id: PresetId; readonly name: string; readonly note: string; readonly pins: readonly string[] }[] = [
  { id: 'plain', name: key('Plain'), note: key('0 gold'), pins: [] },
  { id: 'swarm', name: key('Swarm'), note: key('Marked · Crowded'), pins: ['marked', 'crowded'] },
  { id: 'trial', name: key('Trial'), note: key('Hardened · Volatile'), pins: ['marked', 'hardened', 'volatile'] },
  { id: 'spoils', name: key('Target Loot'), note: key('Favoured · Marked'), pins: ['favoured', 'marked'] },
];

const PACK_CONDITIONS: ReadonlySet<string> = new Set<string>(['marked', 'crowded', 'teeming', 'restless', 'one_kind', 'one_family']);

export function duration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function depthRoman(depth: number): string {
  return ROMAN[depth - 1] ?? String(depth);
}

function percent(share: number): string {
  return `+${Math.round(share * 100)}%`;
}

function gainsText(reward: RunReward): string | null {
  if (reward.xp === 0 && reward.gold === 0 && reward.items === 0 && reward.rarity === 0) return null;
  const same: boolean = reward.xp === reward.gold && reward.gold === reward.items;
  const hasBase: boolean = reward.xp > 0 || reward.gold > 0 || reward.items > 0;
  const gains: string = !hasBase
    ? ''
    : same
      ? t('{xp} experience, gold and items', { xp: percent(reward.xp) })
      : t('{xp} experience, {gold} gold, {items} items', { xp: percent(reward.xp), gold: percent(reward.gold), items: percent(reward.items) });
  if (reward.rarity <= 0) return gains;
  if (gains === '') return t('{rarity}% of drops at least magic', { rarity: Math.round(reward.rarity * 100) });
  return t('{gains}, {rarity}% of drops at least magic', { gains, rarity: Math.round(reward.rarity * 100) });
}

export function rewardText(reward: RunReward, lean: number = 0): string {
  const gains: string | null = gainsText(reward);
  if (lean <= 0) return gains ?? '';
  if (gains === null) return t("{percent} lean toward this ground's gear", { percent: percent(lean) });
  return t("{gains}, {percent} lean toward this ground's gear", { gains, percent: percent(lean) });
}

export function dangerText(danger: number): string {
  return danger <= 0 ? t('Baseline danger') : t('Danger {percent}', { percent: percent(danger) });
}

function conditionCategory(condition: RunCondition): Exclude<ConditionCategory, 'all'> {
  if (condition.shape.lean > 0) return 'spoils';
  if (PACK_CONDITIONS.has(condition.id)) return 'packs';
  return 'traits';
}

function weaponGroupName(content: Content, id: string): string {
  return content.chart.weaponGroups.find((group): boolean => group.id === id)?.name ?? id;
}

export function leanLabel(content: Content, zoneId: string): string {
  const lean: DropLean | null = leanOf(content, zoneId);
  if (lean === null) return '';
  const parts: string[] = [];
  if (lean.weapons.length >= content.chart.weaponGroups.length && lean.weapons.length > 0) {
    parts.push(t('Weapons'));
  } else {
    for (const weapon of lean.weapons) parts.push(weaponGroupName(content, weapon));
  }
  for (const slot of lean.slots) parts.push(slotName(slot));
  if (lean.legendary > 1) parts.push(t('{percent} Legendaries', { percent: percent(lean.legendary - 1) }));
  return parts.join(' · ');
}

function holdsText(kinds: readonly MonsterDef[]): string {
  return kinds.map((kind: MonsterDef): string => kind.name).join(', ');
}

function conditionOf(content: Content, id: string): RunCondition | null {
  return content.runTable.conditions.find((entry: RunCondition): boolean => entry.id === id) ?? null;
}

export function shapedLine(world: World, zoneId: string): string | null {
  const active: RunSetup | null = world.run.active;
  if (active === null || active.zone !== zoneId) return null;
  const depthTag: string = t('Depth {depth} · Level {level}', { depth: depthRoman(active.depth), level: depthLevel(world.content.runTable.depths, active.depth) });
  if (active.pins.length === 0) return depthTag;
  const names: string[] = pinned(world.content, active.pins).map((entry: PinnedCondition): string => {
    const choice: string | null = pickName(world.content, entry.condition.pick, entry.pick);
    return choice === null ? entry.condition.name : t('{condition}: {choice}', { condition: entry.condition.name, choice });
  });
  return t('{depth} · {conditions}', { depth: depthTag, conditions: names.join(' · ') });
}

export function firstPick(world: World): TablePick {
  const reached: ZoneDef[] = reachedLevels(world);
  const unlocked: number = maxUnlockedDepth(world.content, world.run);
  const last: RunSetup | null = world.run.last;
  if (last !== null && reached.some((zone: ZoneDef): boolean => zone.id === last.zone)) {
    const depth: number = Math.min(unlocked, clampDepth(world.content.runTable.depths, last.depth));
    return { zone: last.zone, depth, pins: openPins(world.content, last.pins, depth) };
  }
  return { zone: reached[reached.length - 1]?.id ?? null, depth: unlocked, pins: [] };
}

export function chooseDepth(world: World, pick: TablePick, depth: number): TablePick {
  const unlocked: number = maxUnlockedDepth(world.content, world.run);
  const clamped: number = Math.max(1, Math.min(unlocked, Math.floor(depth)));
  if (clamped === pick.depth) return pick;
  const zone: ZoneDef | undefined = pick.zone === null ? undefined : world.content.zones.get(pick.zone);
  const level: number = depthLevel(world.content.runTable.depths, clamped);
  const open: RunPin[] = openPins(world.content, pick.pins, clamped);
  const allowed: RunPin[] = zone === undefined ? open : open.filter((pin: RunPin): boolean => !tooEarly(world.content, zone, pin.condition, level));
  return { zone: pick.zone, depth: clamped, pins: allowed };
}

export function chooseLevel(world: World, pick: TablePick, zoneId: string): TablePick {
  const zone: ZoneDef | undefined = reachedLevels(world).find((entry: ZoneDef): boolean => entry.id === zoneId);
  if (zone === undefined) return pick;
  const level: number = depthLevel(world.content.runTable.depths, pick.depth);
  const kept = (pin: RunPin): boolean => {
    const condition: RunCondition | null = conditionOf(world.content, pin.condition);
    return pin.pick === null || (condition !== null && pickChoices(world.content, condition.pick, zone).some((choice: PickChoice): boolean => choice.id === pin.pick));
  };
  const allowed: RunPin[] = pick.pins.filter((pin: RunPin): boolean => !tooEarly(world.content, zone, pin.condition, level));
  return { zone: zone.id, depth: pick.depth, pins: allowed.map((pin: RunPin): RunPin => (kept(pin) ? pin : { condition: pin.condition, pick: null })) };
}

export function togglePin(world: World, pick: TablePick, conditionId: string): TablePick {
  if (conditionId === world.content.runTable.forge.condition && !forgeOpen(world)) return pick;
  if (pick.pins.some((pin: RunPin): boolean => pin.condition === conditionId)) {
    return { zone: pick.zone, depth: pick.depth, pins: pick.pins.filter((pin: RunPin): boolean => pin.condition !== conditionId) };
  }
  const condition: RunCondition | null = conditionOf(world.content, conditionId);
  if (condition === null || pick.pins.length >= world.content.runTable.pins || clashIn(world.content, pick.pins, conditionId) !== null || heldByLaw(world.content, conditionId, pick.depth) !== null) return pick;
  const zone: ZoneDef | undefined = pick.zone === null ? undefined : world.content.zones.get(pick.zone);
  const level: number = depthLevel(world.content.runTable.depths, pick.depth);
  if (zone !== undefined && tooEarly(world.content, zone, conditionId, level)) return pick;
  const first: string | null = zone === undefined ? null : (pickChoices(world.content, condition.pick, zone)[0]?.id ?? null);
  return { zone: pick.zone, depth: pick.depth, pins: [...pick.pins, { condition: conditionId, pick: first }] };
}

export function choosePick(pick: TablePick, conditionId: string, value: string): TablePick {
  return { zone: pick.zone, depth: pick.depth, pins: pick.pins.map((pin: RunPin): RunPin => (pin.condition === conditionId ? { condition: pin.condition, pick: value } : pin)) };
}

export function applyPreset(world: World, pick: TablePick, presetId: PresetId): TablePick {
  const preset = PRESET_DEFS.find((entry): boolean => entry.id === presetId);
  if (preset === undefined) return pick;
  let next: TablePick = { zone: pick.zone, depth: pick.depth, pins: [] };
  for (const id of preset.pins) next = togglePin(world, next, id);
  return next;
}

function unready(content: Content, pins: readonly RunPin[]): PinnedCondition | undefined {
  return pinned(content, pins).find((entry: PinnedCondition): boolean => entry.condition.pick !== 'none' && entry.pick === null);
}

function samePins(a: readonly RunPin[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const ids: readonly string[] = a.map((pin: RunPin): string => pin.condition).toSorted();
  const target: readonly string[] = [...b].toSorted();
  return ids.every((id: string, index: number): boolean => id === target[index]);
}

function floorLabel(zone: ZoneDef, index: number, total: number): string {
  if (total <= 1) return t('Enter');
  if (zone.id === 'storm_eye') return t('The Eye');
  return depthRoman(index + 1);
}

function actGroups(world: World, chosenId: string | null): ActTabGroup[] {
  const content: Content = world.content;
  const levels: readonly string[] = content.runTable.levels;
  const reachedIds: ReadonlySet<string> = new Set<string>(reachedLevels(world).map((zone: ZoneDef): string => zone.id));
  const groups: ActTabGroup[] = [];
  for (const act of content.world.acts) {
    const placeMap: Map<string, string> = new Map<string, string>();
    for (const place of act.atlas.places) {
      if (levels.includes(place.zone)) placeMap.set(place.zone, place.chain ?? place.zone);
    }
    const ordered: string[] = levels.filter((id: string): boolean => placeMap.has(id));
    if (ordered.length === 0) continue;
    const byChain: Map<string, ZoneDef[]> = new Map<string, ZoneDef[]>();
    for (const id of ordered) {
      const zone: ZoneDef | undefined = content.zones.get(id);
      const chainId: string = placeMap.get(id) ?? id;
      if (zone === undefined) continue;
      const list: ZoneDef[] = byChain.get(chainId) ?? [];
      list.push(zone);
      byChain.set(chainId, list);
    }
    const chains: GroundChainCard[] = [...byChain.entries()].map(([chainId, zones]: [string, ZoneDef[]]): GroundChainCard => {
      const first: ZoneDef | undefined = zones[0];
      const floors: GroundFloorChip[] = zones.map((zone: ZoneDef, index: number): GroundFloorChip => ({
        id: zone.id,
        label: floorLabel(zone, index, zones.length),
        reached: reachedIds.has(zone.id),
        chosen: zone.id === chosenId,
      }));
      return {
        id: chainId,
        name: first?.name ?? chainId,
        lean: first === undefined ? '' : leanLabel(content, first.id),
        chosen: floors.some((floor: GroundFloorChip): boolean => floor.chosen),
        reached: floors.some((floor: GroundFloorChip): boolean => floor.reached),
        floors,
      };
    });
    const reachedCount: number = ordered.filter((id: string): boolean => reachedIds.has(id)).length;
    groups.push({
      id: act.id,
      title: act.title,
      chains,
      reachedCount,
      hasChosen: ordered.some((id: string): boolean => id === chosenId),
    });
  }
  return groups;
}

export function wardenLine(content: Content, pick: TablePick): string {
  const kind: WardenKind | null = pick.zone === null ? null : wardenKind(content, { zone: pick.zone, depth: pick.depth, pins: pick.pins });
  return kind === null ? '' : t('{name} · {affinity}. {text}', { name: kind.name, affinity: affinityLine(kind.affinity), text: kind.text });
}

export function lawLine(content: Content, depth: number): string {
  const law: DepthLaw | null = lawAt(content, depth);
  return law === null ? '' : tn('{name}: {text} The Warden and every pack leader drop {count} more item.', '{name}: {text} The Warden and every pack leader drop {count} more items.', law.leaderItems, { name: law.name, text: law.text });
}

function depthView(world: World, pick: TablePick): DepthView {
  const depths = world.content.runTable.depths;
  const maxUnlocked: number = maxUnlockedDepth(world.content, world.run);
  const clamped: number = Math.max(1, Math.min(maxUnlocked, clampDepth(depths, pick.depth)));
  const pressure = depthPressure(depths, clamped);
  const reward = setupReward(world.content, { zone: '', depth: clamped, pins: [] });
  const scaling: string =
    clamped === 1
      ? t('Baseline Level {level} trial · Depth Warden at 100%', { level: pressure.level })
      : t('Monsters {life} life · {dmg} damage · {packs} elite packs', {
          life: percent(pressure.life),
          dmg: percent(pressure.damage),
          packs: percent(pressure.rankChance),
        });
  const gains: string = rewardText(reward);
  const nextHint: string =
    clamped >= depths.max
      ? t('Deepest trial')
      : clamped === maxUnlocked
        ? t('Under {limit} · Reach up to Depth {target}', { limit: duration(LADDER.limit), target: depthRoman(paceTarget(depths, clamped, 0)) })
        : t('Depth {best} unlocked', { best: depthRoman(maxUnlocked) });
  return {
    depth: clamped,
    roman: depthRoman(clamped),
    level: pressure.level,
    maxUnlocked,
    maxDepth: depths.max,
    canLower: clamped > 1,
    canRaise: clamped < maxUnlocked,
    scaling,
    gains,
    nextHint,
    warden: wardenLine(world.content, { ...pick, depth: clamped }),
    law: lawLine(world.content, clamped),
  };
}

function pillarSummary(pillar: TemperPillarDef, rank: number): string {
  if (rank <= 0) return t('Per rank: {bonuses}', { bonuses: listText(pillar.mods.map((mod: StatMod): string => describeMod({ ...mod, value: mod.value }))) });
  return listText(pillar.mods.map((mod: StatMod): string => describeMod({ ...mod, value: mod.value * rank })));
}

function temperView(world: World): TemperView {
  const def = world.content.runTable.temper;
  const earned: number = earnedMarks(def, world.run.bestDepth, world.run.clears);
  const spent: number = spentMarks(world.run.temper);
  const available: number = availableMarks(def, world.run);
  const pillars: TemperPillarRow[] = def.pillars.map((pillar: TemperPillarDef): TemperPillarRow => {
    const rank: number = world.run.temper[pillar.id];
    const current: string = pillarSummary(pillar, rank);
    const next: string = rank >= def.pillarMax ? t('Max rank') : t('Next: {bonuses}', { bonuses: pillarSummary(pillar, rank + 1) });
    return {
      id: pillar.id,
      name: pillar.name,
      rank,
      max: def.pillarMax,
      current,
      next,
      canAdd: available > 0 && rank < def.pillarMax,
      canRemove: rank > 0,
    };
  });
  return {
    earned,
    spent,
    available,
    maxMarks: def.maxMarks,
    bestDepth: world.run.bestDepth,
    clears: world.run.clears,
    canReset: spent > 0,
    pillars,
  };
}

function setOutAction(world: World, zone: ZoneDef | null, depth: number, pins: readonly RunPin[], locked: boolean): TableAction {
  if (locked) {
    return { command: null, label: t('Set out'), note: t('Requires Level {level}', { level: world.content.runTable.minLevel }), short: false };
  }
  if (zone === null) return { command: null, label: t('Set out'), note: t(TABLE_WORDS.noLevels), short: false };
  const price: number = runPrice(world.content, zone, pins, depth);
  const short: boolean = isShort(price, world.player.gold);
  const label: string = price > 0 ? t('Set out · {gold} gold', { gold: price }) : t('Set out');
  const waiting: PinnedCondition | undefined = unready(world.content, pins);
  if (waiting !== undefined) return { command: null, label, note: t('Pick one for {condition}', { condition: waiting.condition.name }), short: false };
  const note: string = short ? goldShortText(price, world.player.gold) : pins.length === 0 ? t(TABLE_WORDS.plain) : t('{count} pinned', { count: pins.length });
  return { command: short ? null : { type: 'set_out', setup: { zone: zone.id, depth, pins } }, label, note, short };
}

function againAction(world: World, locked: boolean): TableAction {
  const last: RunSetup | null = world.run.last;
  if (last === null) return { command: null, label: t('Again'), note: t(TABLE_WORDS.noLast), short: false };
  if (locked) return { command: null, label: t('Again'), note: t('Requires Level {level}', { level: world.content.runTable.minLevel }), short: false };
  const zone: ZoneDef | undefined = reachedLevels(world).find((entry: ZoneDef): boolean => entry.id === last.zone);
  if (zone === undefined) return { command: null, label: t('Again'), note: t(TABLE_WORDS.lastGone), short: false };
  const depth: number = Math.min(maxUnlockedDepth(world.content, world.run), clampDepth(world.content.runTable.depths, last.depth));
  const setup: RunSetup = { zone: last.zone, depth, pins: openPins(world.content, last.pins, depth) };
  const price: number = runPrice(world.content, zone, setup.pins, setup.depth);
  const short: boolean = isShort(price, world.player.gold);
  const tag: string = t('{zone} · Depth {depth}', { zone: zone.name, depth: depthRoman(depth) });
  const names: string = pinned(world.content, setup.pins).map((entry: PinnedCondition): string => entry.condition.name).join(', ');
  const note: string = short ? goldShortText(price, world.player.gold) : names === '' ? tag : t('{tag} · {conditions}', { tag, conditions: names });
  return { command: short ? null : { type: 'set_out', setup, again: true }, label: price > 0 ? t('Again · {gold} gold', { gold: price }) : t('Again'), note, short };
}

function summaryLine(world: World): string {
  const minLevel: number = world.content.runTable.minLevel;
  if (world.run.clears === 0) return t('Level {level}+ · Clear Depths to summon Wardens and earn Storm Marks', { level: minLevel });
  return t('Level {level}+ · Best Depth {best} · {clears} cleared', { level: minLevel, best: depthRoman(Math.max(1, world.run.bestDepth)), clears: world.run.clears });
}

export function tableView(world: World, pick: TablePick): TableView {
  const content: Content = world.content;
  const minLevel: number = content.runTable.minLevel;
  const playerLevel: number = world.player.level;
  const locked: boolean = playerLevel < minLevel;
  const lockBanner: string | null = locked
    ? t('Descent opens at Level {need}. You are Level {level} ({left} to go).', { need: minLevel, level: playerLevel, left: minLevel - playerLevel })
    : null;
  const reached: ZoneDef[] = reachedLevels(world);
  const zone: ZoneDef | null = reached.find((entry: ZoneDef): boolean => entry.id === pick.zone) ?? null;
  const depthInfo: DepthView = depthView(world, pick);
  const activeLevel: number = depthInfo.level;
  const full: boolean = pick.pins.length >= content.runTable.pins;
  const conditions: ConditionRow[] = content.runTable.conditions.filter((condition: RunCondition): boolean => condition.id !== content.runTable.forge.condition || forgeOpen(world)).map((condition: RunCondition): ConditionRow => {
    const at: number = pick.pins.findIndex((pin: RunPin): boolean => pin.condition === condition.id);
    const trial: readonly RunPin[] = at >= 0 ? pick.pins : [...pick.pins, { condition: condition.id, pick: null }];
    const index: number = at >= 0 ? at : trial.length - 1;
    const price: number = zone === null ? 0 : (pinPrices(content, zone, trial, depthInfo.depth)[index] ?? 0);
    const chosen: string | null = at >= 0 ? (pick.pins[at]?.pick ?? null) : null;
    const clash: string | null = at >= 0 ? null : clashIn(content, pick.pins, condition.id);
    const held: DepthLaw | null = at >= 0 ? null : heldByLaw(content, condition.id, depthInfo.depth);
    const clashName: string | null = clash === null ? (held?.name ?? null) : (conditionOf(content, clash)?.name ?? clash);
    const choices: PickChoice[] = zone === null ? [] : pickChoices(content, condition.pick, zone);
    const empty: boolean = condition.pick !== 'none' && zone !== null && choices.length === 0;
    const from: number = conditionFrom(content, condition);
    const early: boolean = zone !== null && from > activeLevel;
    return {
      id: condition.id,
      name: condition.name,
      text: condition.text,
      category: conditionCategory(condition),
      price,
      reward: rewardText(condition.reward, condition.shape.lean),
      danger: clashName !== null ? t('Cannot be pinned with {condition}', { condition: clashName }) : early ? t('From level {level}', { level: from }) : empty ? t(TABLE_WORDS.nothingHere) : dangerText(condition.danger),
      pinned: at >= 0,
      open: at >= 0 || (!full && zone !== null && clashName === null && !empty && !early),
      kinds: at >= 0 ? choices.map((choice: PickChoice): KindChip => ({ id: choice.id, name: choice.name, chosen: choice.id === chosen })) : [],
    };
  });
  const combinedReward: RunReward = setupReward(content, { zone: zone?.id ?? '', depth: depthInfo.depth, pins: pick.pins });
  const destination: string =
    zone === null
      ? t('No ground selected · Depth {depth} · Level {level}', { depth: depthInfo.roman, level: depthInfo.level })
      : t('{zone} · Depth {depth} · Level {level}', { zone: zone.name, depth: depthInfo.roman, level: depthInfo.level });
  const presets: PresetChip[] = PRESET_DEFS.map((preset): PresetChip => ({
    id: preset.id,
    name: t(preset.name),
    note: t(preset.note),
    active: samePins(pick.pins, preset.pins),
  }));
  return {
    minLevel,
    playerLevel,
    locked,
    lockBanner,
    summary: summaryLine(world),
    destination,
    depth: depthInfo,
    acts: actGroups(world, zone?.id ?? null),
    levels: reached.map((entry: ZoneDef): LevelRow => ({
      id: entry.id,
      name: entry.name,
      range: t('Level {level}', { level: depthInfo.level }),
      holds: holdsText(levelKinds(content, entry)),
      lean: leanLabel(content, entry.id),
      chosen: entry.id === zone?.id,
    })),
    presets,
    conditions,
    pinsUsed: pick.pins.length,
    maxPins: content.runTable.pins,
    pinsLeft: content.runTable.pins - pick.pins.length,
    price: zone === null ? 0 : runPrice(content, zone, pick.pins, depthInfo.depth),
    danger: dangerText(dangerOf(content, pick.pins, depthInfo.depth)),
    reward: rewardText(combinedReward, leanBoostOf(content, pick.pins) - 1),
    setOut: setOutAction(world, zone, depthInfo.depth, pick.pins, locked),
    again: againAction(world, locked),
    temper: temperView(world),
  };
}
