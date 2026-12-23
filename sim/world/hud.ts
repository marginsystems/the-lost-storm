import type { SkillDef } from '../content/types.ts';
import { activeQuests } from './quests.ts';
import type { ItemInstance, PlayerState, World } from './types.ts';

export const HUD_PARTS = ['frame', 'life', 'mana', 'xp', 'gold', 'quests', 'inventory', 'character', 'chart', 'map', 'minimap'] as const;
export type HudPart = (typeof HUD_PARTS)[number];

export const HUD_FRAME: readonly HudPart[] = ['frame', 'life', 'inventory'];

const MAP_AFTER: number = 2;

export interface HudView {
  readonly parts: readonly HudPart[];
  readonly slots: readonly number[];
}

function earnedGear(world: World, item: ItemInstance | null): boolean {
  if (item === null) return false;
  const starter: boolean = world.content.player.startingItems.includes(item.base);
  return !starter || (world.content.itemBases.get(item.base)?.wear.length ?? 0) === 0;
}

export function usable(player: PlayerState, skill: SkillDef): boolean {
  return skill.damage.weaponPercent <= 0 || player.equipped.weapon !== null;
}

function costly(skill: SkillDef | null): boolean {
  return skill !== null && skill.manaCost > 0;
}

export function manaShown(world: World): boolean {
  return world.content.player.manaShows === 'always' || world.player.skills.some(costly);
}

function armed(world: World, item: ItemInstance | null): boolean {
  return item !== null && earnedGear(world, item) && (world.content.itemBases.get(item.base)?.book ?? null) === null;
}

function dressed(world: World): boolean {
  return Object.entries(world.player.equipped).some(([slot, item]: [string, ItemInstance | null]): boolean => slot !== 'weapon' && armed(world, item));
}

function seasoned(player: PlayerState): boolean {
  return player.level > 1;
}

function fighting(world: World): boolean {
  const player: PlayerState = world.player;
  const holds = (item: ItemInstance | null): boolean => armed(world, item);
  return seasoned(player) || player.xp > 0 || player.gold > 0 || player.visited.length > 1 || filledSlots(player).length > 0 || player.inventory.some(holds) || Object.values(player.equipped).some(holds);
}

function filledSlots(player: PlayerState): number[] {
  return player.skills.flatMap((skill: SkillDef | null, slot: number): number[] => (skill !== null && usable(player, skill) ? [slot] : []));
}

export function hudView(world: World): HudView {
  const player: PlayerState = world.player;
  const frame: boolean = fighting(world);
  const earned: Readonly<Record<HudPart, boolean>> = {
    frame,
    life: frame,
    mana: frame && manaShown(world),
    xp: seasoned(player) || player.xp > 0,
    gold: player.gold > 0,
    quests: activeQuests(world).length > 0,
    inventory: frame,
    character: seasoned(player) || dressed(world),
    chart: seasoned(player) || player.skillPoints > 0 || player.allocated.length > 0,
    map: player.waypoints.length > 0 || player.visited.length > MAP_AFTER,
    minimap: player.visited.length > 1,
  };
  return { parts: HUD_PARTS.filter((part: HudPart): boolean => earned[part]), slots: filledSlots(player) };
}

export function metOthers(world: World): boolean {
  return seasoned(world.player) || world.player.visited.length > 1;
}

export function hudBegun(world: World): boolean {
  const player: PlayerState = world.player;
  const found = (item: ItemInstance | null): boolean => earnedGear(world, item);
  const owns: boolean = player.inventory.some(found) || Object.values(player.equipped).some(found);
  return owns || player.xp > 0 || player.level > 1 || player.gold > 0 || world.player.visited.length > 1 || activeQuests(world).length > 0 || filledSlots(player).length > 0;
}

export function hudHidden(world: World): boolean {
  return world.zone.flash !== null || !hudBegun(world);
}

export function hintShown(world: World): boolean {
  return world.dialogue === null && world.service === null && world.zone.flash === null;
}

export function partShown(world: World, part: HudPart): boolean {
  return !hudHidden(world) && hudView(world).parts.includes(part);
}
