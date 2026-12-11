import type { RunCondition, RunReward } from '../../sim/content/run-table-types.ts';
import type { Content, MonsterDef, ZoneDef } from '../../sim/content/types.ts';
import { pinPrices, reachedLevels, runPrice } from '../../sim/world/run-table.ts';
import { levelKinds, pickChoices, pickName } from '../../sim/world/run-picks.ts';
import type { PickChoice } from '../../sim/world/run-picks.ts';
import { clashIn, conditionFrom, dangerOf, leanBoostOf, pinned, rewardOf, tooEarly } from '../../sim/world/run-state.ts';
import type { PinnedCondition } from '../../sim/world/run-state.ts';
import type { RunPin, RunSetup } from '../../sim/world/run-types.ts';
import type { Command, World } from '../../sim/world/types.ts';
import { goldShortText, isShort } from './gold-short.ts';
import { key, t } from '../../sim/text/translate.ts';

export interface TablePick {
  readonly zone: string | null;
  readonly pins: readonly RunPin[];
}

export interface LevelRow {
  readonly id: string;
  readonly name: string;
  readonly range: string;
  readonly holds: string;
  readonly chosen: boolean;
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
  readonly price: number;
  readonly reward: string;
  readonly danger: string;
  readonly pinned: boolean;
  readonly open: boolean;
  readonly kinds: readonly KindChip[];
}

export interface TableAction {
  readonly command: Command | null;
  readonly label: string;
  readonly note: string;
  readonly short: boolean;
}

export interface TableView {
  readonly levels: readonly LevelRow[];
  readonly conditions: readonly ConditionRow[];
  readonly pinsLeft: number;
  readonly price: number;
  readonly danger: string;
  readonly reward: string;
  readonly setOut: TableAction;
  readonly again: TableAction;
}

const TABLE_WORDS = {
  noLevels: key('No level to set out to yet'),
  nothingHere: key('Nothing to pick on this level'),
  plain: key('No conditions: an ordinary descent'),
  noLast: key('Nothing set out from here yet'),
  lastGone: key('That level cannot be reached'),
} as const;

function percent(share: number): string {
  return `+${Math.round(share * 100)}%`;
}

function gainsText(reward: RunReward): string | null {
  if (reward.xp === 0 && reward.gold === 0 && reward.items === 0 && reward.rarity === 0) return null;
  const same: boolean = reward.xp === reward.gold && reward.gold === reward.items;
  const gains: string = same ? t('{xp} experience, gold and items', { xp: percent(reward.xp) }) : t('{xp} experience, {gold} gold, {items} items', { xp: percent(reward.xp), gold: percent(reward.gold), items: percent(reward.items) });
  return reward.rarity > 0 ? t('{gains}, {rarity}% of drops at least magic', { gains, rarity: Math.round(reward.rarity * 100) }) : gains;
}

export function rewardText(reward: RunReward, lean: number = 0): string {
  const gains: string | null = gainsText(reward);
  if (lean <= 0) return gains ?? '';
  if (gains === null) return t("{percent} lean toward this level's gear", { percent: percent(lean) });
  return t("{gains}, {percent} lean toward this level's gear", { gains, percent: percent(lean) });
}

export function dangerText(danger: number): string {
  return danger <= 0 ? t('No added danger') : t('Danger {percent}', { percent: percent(danger) });
}

function rangeText(zone: ZoneDef): string {
  const levels: number[] = zone.packs.map((pack): number => pack.level ?? zone.level);
  const least: number = Math.min(zone.level, ...levels);
  const most: number = Math.max(zone.levelUpTo, ...levels);
  return least === most ? t('Level {level}', { level: least }) : t('Level {least}–{most}', { least, most });
}

function holdsText(kinds: readonly MonsterDef[]): string {
  return kinds.map((kind: MonsterDef): string => kind.name).join(', ');
}

function conditionOf(content: Content, id: string): RunCondition | null {
  return content.runTable.conditions.find((entry: RunCondition): boolean => entry.id === id) ?? null;
}

export function shapedLine(world: World, zoneId: string): string | null {
  const active: RunSetup | null = world.run.active;
  if (active === null || active.zone !== zoneId || active.pins.length === 0) return null;
  const names: string[] = pinned(world.content, active.pins).map((entry: PinnedCondition): string => {
    const choice: string | null = pickName(world.content, entry.condition.pick, entry.pick);
    return choice === null ? entry.condition.name : t('{condition}: {choice}', { condition: entry.condition.name, choice });
  });
  return t('Shaped · {conditions}', { conditions: names.join(' · ') });
}

export function firstPick(world: World): TablePick {
  const reached: ZoneDef[] = reachedLevels(world);
  const last: RunSetup | null = world.run.last;
  if (last !== null && reached.some((zone: ZoneDef): boolean => zone.id === last.zone)) return { zone: last.zone, pins: last.pins };
  return { zone: reached[reached.length - 1]?.id ?? null, pins: [] };
}

export function chooseLevel(world: World, pick: TablePick, zoneId: string): TablePick {
  const zone: ZoneDef | undefined = reachedLevels(world).find((entry: ZoneDef): boolean => entry.id === zoneId);
  if (zone === undefined) return pick;
  const kept = (pin: RunPin): boolean => {
    const condition: RunCondition | null = conditionOf(world.content, pin.condition);
    return pin.pick === null || (condition !== null && pickChoices(world.content, condition.pick, zone).some((choice: PickChoice): boolean => choice.id === pin.pick));
  };
  const allowed: RunPin[] = pick.pins.filter((pin: RunPin): boolean => !tooEarly(world.content, zone, pin.condition));
  return { zone: zone.id, pins: allowed.map((pin: RunPin): RunPin => (kept(pin) ? pin : { condition: pin.condition, pick: null })) };
}

export function togglePin(world: World, pick: TablePick, conditionId: string): TablePick {
  if (pick.pins.some((pin: RunPin): boolean => pin.condition === conditionId)) return { zone: pick.zone, pins: pick.pins.filter((pin: RunPin): boolean => pin.condition !== conditionId) };
  const condition: RunCondition | null = conditionOf(world.content, conditionId);
  if (condition === null || pick.pins.length >= world.content.runTable.pins || clashIn(world.content, pick.pins, conditionId) !== null) return pick;
  const zone: ZoneDef | undefined = pick.zone === null ? undefined : world.content.zones.get(pick.zone);
  if (zone !== undefined && tooEarly(world.content, zone, conditionId)) return pick;
  const first: string | null = zone === undefined ? null : (pickChoices(world.content, condition.pick, zone)[0]?.id ?? null);
  return { zone: pick.zone, pins: [...pick.pins, { condition: conditionId, pick: first }] };
}

export function choosePick(pick: TablePick, conditionId: string, value: string): TablePick {
  return { zone: pick.zone, pins: pick.pins.map((pin: RunPin): RunPin => (pin.condition === conditionId ? { condition: pin.condition, pick: value } : pin)) };
}

function unready(content: Content, pins: readonly RunPin[]): PinnedCondition | undefined {
  return pinned(content, pins).find((entry: PinnedCondition): boolean => entry.condition.pick !== 'none' && entry.pick === null);
}

function setOutAction(world: World, zone: ZoneDef | null, pins: readonly RunPin[]): TableAction {
  if (zone === null) return { command: null, label: t('Set out'), note: t(TABLE_WORDS.noLevels), short: false };
  const price: number = runPrice(world.content, zone, pins);
  const short: boolean = isShort(price, world.player.gold);
  const label: string = price > 0 ? t('Set out · {gold} gold', { gold: price }) : t('Set out');
  const waiting: PinnedCondition | undefined = unready(world.content, pins);
  if (waiting !== undefined) return { command: null, label, note: t('Pick one for {condition}', { condition: waiting.condition.name }), short: false };
  const note: string = short ? goldShortText(price, world.player.gold) : pins.length === 0 ? t(TABLE_WORDS.plain) : '';
  return { command: short ? null : { type: 'set_out', setup: { zone: zone.id, pins } }, label, note, short };
}

function againAction(world: World): TableAction {
  const last: RunSetup | null = world.run.last;
  if (last === null) return { command: null, label: t('Again'), note: t(TABLE_WORDS.noLast), short: false };
  const zone: ZoneDef | undefined = reachedLevels(world).find((entry: ZoneDef): boolean => entry.id === last.zone);
  if (zone === undefined) return { command: null, label: t('Again'), note: t(TABLE_WORDS.lastGone), short: false };
  const price: number = runPrice(world.content, zone, last.pins);
  const short: boolean = isShort(price, world.player.gold);
  const names: string = pinned(world.content, last.pins).map((entry: PinnedCondition): string => entry.condition.name).join(', ');
  const note: string = short ? goldShortText(price, world.player.gold) : names === '' ? zone.name : t('{zone}: {conditions}', { zone: zone.name, conditions: names });
  return { command: short ? null : { type: 'set_out', setup: last }, label: price > 0 ? t('Again · {gold} gold', { gold: price }) : t('Again'), note, short };
}

export function tableView(world: World, pick: TablePick): TableView {
  const content: Content = world.content;
  const reached: ZoneDef[] = reachedLevels(world);
  const zone: ZoneDef | null = reached.find((entry: ZoneDef): boolean => entry.id === pick.zone) ?? null;
  const full: boolean = pick.pins.length >= content.runTable.pins;
  const conditions: ConditionRow[] = content.runTable.conditions.map((condition: RunCondition): ConditionRow => {
    const at: number = pick.pins.findIndex((pin: RunPin): boolean => pin.condition === condition.id);
    const trial: readonly RunPin[] = at >= 0 ? pick.pins : [...pick.pins, { condition: condition.id, pick: null }];
    const index: number = at >= 0 ? at : trial.length - 1;
    const price: number = zone === null ? 0 : (pinPrices(content, zone, trial)[index] ?? 0);
    const chosen: string | null = at >= 0 ? (pick.pins[at]?.pick ?? null) : null;
    const clash: string | null = at >= 0 ? null : clashIn(content, pick.pins, condition.id);
    const clashName: string = clash === null ? '' : (conditionOf(content, clash)?.name ?? clash);
    const choices: PickChoice[] = zone === null ? [] : pickChoices(content, condition.pick, zone);
    const empty: boolean = condition.pick !== 'none' && zone !== null && choices.length === 0;
    const from: number = conditionFrom(content, condition);
    const early: boolean = zone !== null && from > zone.level;
    return {
      id: condition.id,
      name: condition.name,
      text: condition.text,
      price,
      reward: rewardText(condition.reward, condition.shape.lean),
      danger: clash !== null ? t('Cannot be pinned with {condition}', { condition: clashName }) : early ? t('From level {level}', { level: from }) : empty ? t(TABLE_WORDS.nothingHere) : dangerText(condition.danger),
      pinned: at >= 0,
      open: at >= 0 || (!full && zone !== null && clash === null && !empty && !early),
      kinds: at >= 0 ? choices.map((choice: PickChoice): KindChip => ({ id: choice.id, name: choice.name, chosen: choice.id === chosen })) : [],
    };
  });
  return {
    levels: reached.map((entry: ZoneDef): LevelRow => ({ id: entry.id, name: entry.name, range: rangeText(entry), holds: holdsText(levelKinds(content, entry)), chosen: entry.id === zone?.id })),
    conditions,
    pinsLeft: content.runTable.pins - pick.pins.length,
    price: zone === null ? 0 : runPrice(content, zone, pick.pins),
    danger: dangerText(dangerOf(content, pick.pins)),
    reward: rewardText(rewardOf(content, pick.pins), leanBoostOf(content, pick.pins) - 1),
    setOut: setOutAction(world, zone, pick.pins),
    again: againAction(world),
  };
}
