import { boonStatMods } from '../boons.ts';
import type { Content, EmpowerLook, ItemSlot, PowerDef, SkillDef, SkillMod, SkillVariant, StatBlock, XpReduction } from '../content/types.ts';
import { isUnidentified } from '../identify.ts';
import { isStoryItem, slotOf, sortItemSlots } from '../items.ts';
import { applyXp, canAllocate, findNode, gapScale, heldChanges, offersChange, refundCost, refundState, respecCost, respecState, xpLevel, xpReduction } from '../progression.ts';
import type { ChartChange } from '../progression.ts';
import type { XpResult } from '../progression.ts';
import { armedFlag, ownedGroups, starterFor, wantedGroups } from '../save-arm.ts';
import { assignSlot, chartSkills } from '../skill-book.ts';
import { computeStats, modTargets, variantChain } from '../stats.ts';
import { cachedStats, heroBuild, resolveCachedSkill, type HeroBuildSnapshot } from '../hero-cache.ts';
import { heldGroup } from '../weapons.ts';
import { buffMods, heldPowers, wornVariants, wouldPassLimit } from '../powers.ts';
import { heroStanceMods, stanceMods } from '../stances.ts';
import { fits, placeAt, placeIn } from '../stacks.ts';
import { writeFlags } from './flags.ts';
import { dropOnGround } from './ground.ts';
import { forget, learn } from './learn.ts';
import { monsterXpScale } from './monster-xp.ts';
import { toRecovery } from './momentum.ts';
import { lootOwner } from './party.ts';
import { swornVows, vowMods } from './vow-rules.ts';
import { shapedHere } from './run-state.ts';
import { temperMods } from './run-temper.ts';
import type { ArmedWhere, EmpowerState, ItemInstance, PlayerState, World } from './types.ts';

export function refreshPlayer(world: World): void {
  refreshHero(world, world.player);
}

function buildOf(content: Content, player: PlayerState): HeroBuildSnapshot {
  return heroBuild(content, player, (): readonly PowerDef[] => heldPowers(content, player.equipped, player.powers), (): readonly SkillVariant[] => wornVariants(content, player.equipped));
}

export function chartStats(world: World, player: PlayerState, allocated: readonly string[]): StatBlock {
  const temper = player === world.player && world.setAside === null ? temperMods(world.content.runTable.temper, world.run.temper) : [];
  const boons = world.setAside === null ? boonStatMods(world.content, player.flags) : [];
  if (allocated === player.allocated) {
    const build = buildOf(world.content, player);
    return cachedStats(build, [...buffMods(player.powers, player.wielding), ...stanceMods(build.stances, player.powers.stances), ...temper, ...boons, ...vowMods(player.powers)]);
  }
  const bearer: PlayerState = { ...player, allocated: [...allocated] };
  return computeStats(world.content, player.level, player.equipped, allocated, [...buffMods(player.powers, player.wielding), ...heroStanceMods(world.content, bearer), ...temper, ...boons, ...vowMods(player.powers)], player.wielding);
}

function reckonHero(world: World, player: PlayerState): void {
  player.wielding = heldGroup(world.content, player.equipped);
  player.powers.sworn = player === world.player && world.setAside === null && shapedHere(world) !== null ? swornVows(world.content, world.run) : [];
  const build = buildOf(world.content, player);
  const temper = player === world.player && world.setAside === null ? temperMods(world.content.runTable.temper, world.run.temper) : [];
  const boons = world.setAside === null ? boonStatMods(world.content, player.flags) : [];
  player.stats = cachedStats(build, [...buffMods(player.powers, player.wielding), ...stanceMods(build.stances, player.powers.stances), ...temper, ...boons, ...vowMods(player.powers)]);
  player.skills = player.bar.map((id: string | null): SkillDef | null => {
    const skill: SkillDef | undefined = id === null ? undefined : world.content.skills.get(id);
    return skill === undefined ? null : resolveCachedSkill(build, skill, player.stats);
  });
  player.maxLife = player.stats.maxLife;
  player.life = Math.min(player.life, player.maxLife);
  player.mana = Math.min(player.mana, player.stats.maxMana);
}

export function refreshHero(world: World, player: PlayerState): void {
  reckonHero(world, player);
  world.events.push({ type: 'character_changed' });
}

export function refreshPowers(world: World, player: PlayerState): void {
  reckonHero(world, player);
  world.events.push({ type: 'powers_changed', hero: player.id });
}

export function heldForm(content: Content, player: PlayerState, base: SkillDef): SkillDef {
  return resolveCachedSkill(buildOf(content, player), base, player.stats);
}

export function heldLook(world: World, skillId: string): EmpowerLook | null {
  const player: PlayerState = world.player;
  const base: SkillDef | undefined = world.content.skills.get(skillId);
  if (base === undefined) return null;
  const through: readonly string[] = variantChain(world.content, base, player.allocated, heldPowers(world.content, player.equipped, player.powers), wornVariants(world.content, player.equipped), player.wielding, player.changes).through;
  const held: EmpowerState | undefined = player.powers.empowers.find((entry: EmpowerState): boolean => entry.look !== null && entry.skillMods.some((mod: SkillMod): boolean => modTargets(world.content, mod, through)));
  return held?.look ?? null;
}

export function killXp(world: World, xp: number, level: number, share: number = gapScale(world.content.player.xp.gap, world.player.level, level), heroLevel: number = world.player.level): number {
  const gained: number = Math.round(xp * monsterXpScale(world.content.world.scaling, xpLevel(world.content.player.xp.gap, heroLevel, level)) * share);
  return xp > 0 ? Math.max(1, gained) : gained;
}

export function bountyReduction(bounty: number, full: number, last: XpReduction | null): XpReduction | null {
  if (last === null || full <= 0 || bounty >= full) return null;
  return { side: last.side, share: bounty / full };
}

export function killReduction(world: World, level: number, hero: PlayerState = world.player): XpReduction | null {
  return xpReduction(world.content.player.xp.gap, hero.level, level);
}

export function grantXp(world: World, amount: number, reduced: XpReduction | null = null, player: PlayerState = world.player): void {
  const result: XpResult = applyXp(world.content.player.xp, player.level, player.xp, amount);
  player.xp = result.xp;
  world.events.push({ type: 'xp', hero: player.id, amount, reduced });
  if (result.levelsGained === 0) return;
  player.level = result.level;
  const points: number = result.levelsGained * world.content.chart.pointsPerLevel;
  player.skillPoints += points;
  world.events.push({ type: 'chart_point', hero: player.id, source: 'level', points });
  refreshHero(world, player);
  player.life = player.maxLife;
  player.mana = player.stats.maxMana;
  world.events.push({ type: 'level_up', hero: player.id, level: player.level });
}

export function addToInventory(world: World, item: ItemInstance, hero: PlayerState = world.player): boolean {
  if (!fits(world.content, hero.inventory, item)) return false;
  placeIn(world.content, hero.inventory, item);
  return true;
}

function refreshEquipment(world: World, player: PlayerState): void {
  const dependsOnGear = (skill: SkillDef): boolean => {
    const damage = world.content.skills.get(skill.form)?.damage;
    return damage?.dpsSupport !== undefined || damage?.dpsFalloff !== undefined || damage?.shortfall !== undefined;
  };
  if (player.pivot !== null && dependsOnGear(player.pivot.skill)) player.pivot = null;
  const action = player.action;
  if (action !== null && action.phase !== 'recovery' && dependsOnGear(action.skill)) {
    toRecovery(player, action);
    player.combo = null;
  }
  refreshHero(world, player);
}

export function equipFromInventory(world: World, inventoryIndex: number, player: PlayerState = world.player): void {
  const item: ItemInstance | null = player.inventory[inventoryIndex] ?? null;
  if (item === null) return;
  const slot: ItemSlot | null = slotOf(world.content, item);
  if (slot === null) return;
  if (world.setAside !== null) {
    world.events.push({ type: 'notice', reason: 'duel_gear', hero: player.id });
    return;
  }
  if (isUnidentified(item)) {
    world.events.push({ type: 'notice', reason: 'unidentified', hero: player.id });
    return;
  }
  if (wouldPassLimit(world.content, player.equipped, item)) {
    world.events.push({ type: 'notice', reason: 'legendary_limit', hero: player.id });
    return;
  }
  player.inventory[inventoryIndex] = player.equipped[slot];
  player.equipped[slot] = item;
  refreshEquipment(world, player);
}

export function unequip(world: World, slot: ItemSlot, player: PlayerState = world.player): void {
  const item: ItemInstance | null = player.equipped[slot];
  if (item === null) return;
  if (world.setAside !== null) {
    world.events.push({ type: 'notice', reason: 'duel_gear', hero: player.id });
    return;
  }
  if (!addToInventory(world, item, player)) {
    world.events.push({ type: 'notice', reason: 'inventory_full', hero: player.id });
    return;
  }
  player.equipped[slot] = null;
  refreshEquipment(world, player);
}

export function dropFromInventory(world: World, inventoryIndex: number, player: PlayerState = world.player): void {
  const item: ItemInstance | null = player.inventory[inventoryIndex] ?? null;
  if (item === null || isStoryItem(world.content, item)) return;
  player.inventory[inventoryIndex] = null;
  dropOnGround(world, player.pos, { kind: 'item', item }).discarded = true;
  world.events.push({ type: 'character_changed' });
}

export function arrangeInventory(world: World, from: number, to: number, player: PlayerState = world.player): void {
  if (placeAt(world.content, player.inventory, from, player.inventory, to)) world.events.push({ type: 'character_changed' });
}

export function sortInventory(world: World, player: PlayerState = world.player): void {
  const sorted: (ItemInstance | null)[] = sortItemSlots(world.content, player.inventory);
  let moved: boolean = false;
  for (let index: number = 0; index < sorted.length; index += 1) {
    if (sorted[index] !== (player.inventory[index] ?? null)) {
      moved = true;
      break;
    }
  }
  if (!moved) return;
  player.inventory = sorted;
  world.events.push({ type: 'character_changed' });
}

export function slotSkill(world: World, slot: number, skill: string | null, player: PlayerState = world.player): void {
  if (skill !== null && !player.learned.includes(skill)) return;
  if (player.action !== null && player.action.slot !== null) return;
  player.bar = assignSlot(player.bar, slot, skill);
  refreshHero(world, player);
}

function layStarter(world: World, item: ItemInstance, player: PlayerState): ArmedWhere {
  if (player.equipped.weapon === null && world.setAside === null) {
    player.equipped.weapon = item;
    return 'hand';
  }
  if (addToInventory(world, item, player)) return 'bag';
  dropOnGround(world, player.pos, { kind: 'item', item }, lootOwner(world, player));
  return 'ground';
}

function armForChart(world: World, player: PlayerState): void {
  const wanted: ReadonlySet<string> = wantedGroups(world.content, player.allocated);
  const owned: ReadonlySet<string> = ownedGroups(world.content, [...Object.values(player.equipped), ...player.company.flatMap((member): (ItemInstance | null)[] => Object.values(member.gear)), ...player.inventory, ...(player === world.player ? [...world.stash, ...world.satchel] : []), ...(world.setAside === null ? [] : Object.values(world.setAside))]);
  for (const group of world.content.chart.weaponGroups) {
    const flag: string = armedFlag(group.id);
    if (!wanted.has(group.id) || owned.has(group.id) || player.flags[flag] !== undefined) continue;
    const item: ItemInstance | null = starterFor(world.content, group, world.nextItemUid, player.level);
    if (item === null) continue;
    world.nextItemUid += 1;
    writeFlags(world, { [flag]: layStarter(world, item, player) }, player);
  }
}

export function allocateNode(world: World, nodeId: string, player: PlayerState = world.player): void {
  if (!canAllocate(world.content, player.allocated, player.skillPoints, nodeId)) return;
  player.allocated.push(nodeId);
  player.skillPoints -= 1;
  const unlock: string | null = findNode(world.content, nodeId)?.unlock ?? null;
  if (unlock !== null) learn(world, unlock, player);
  armForChart(world, player);
  refreshHero(world, player);
}

function pay(world: World, player: PlayerState, change: ChartChange, price: number): boolean {
  if (change === 'no_gold') world.events.push({ type: 'notice', reason: 'no_gold', hero: player.id });
  if (change !== 'ready') return false;
  player.gold -= price;
  return true;
}

export function refundNode(world: World, nodeId: string, player: PlayerState = world.player): void {
  if (!pay(world, player, refundState(world.content, player, nodeId), refundCost(world.content, player.level, 1))) return;
  player.allocated = player.allocated.filter((id: string): boolean => id !== nodeId);
  player.skillPoints += 1;
  player.changes = heldChanges(world.content, player.allocated, player.changes);
  const unlock: string | null = findNode(world.content, nodeId)?.unlock ?? null;
  if (unlock !== null && !chartSkills(world.content, player.allocated).includes(unlock)) forget(world, unlock, player);
  refreshHero(world, player);
}

export function respecChart(world: World, player: PlayerState = world.player): void {
  const points: number = player.allocated.length;
  if (!pay(world, player, respecState(world.content, player), respecCost(world.content, player))) return;
  player.freeReset = false;
  for (const skill of chartSkills(world.content, player.allocated)) forget(world, skill, player);
  player.allocated = [];
  player.changes = {};
  player.skillPoints += points;
  refreshHero(world, player);
}

export function chooseChange(world: World, skill: string, becomes: string, player: PlayerState = world.player): void {
  if (!offersChange(world.content, player.allocated, skill, becomes) || player.changes[skill] === becomes) return;
  player.changes = { ...player.changes, [skill]: becomes };
  refreshHero(world, player);
}
