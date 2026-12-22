import type { Condition, ObjectiveDef, ObjectiveState, QuestDef, QuestState, RestraintMark } from '../content/types.ts';
import { isUnidentified } from '../identify.ts';
import { shoreDepth } from './shore.ts';
import type { ItemInstance, PlayerState, World } from './types.ts';
import { vaultState, zoneVault, type VaultLock } from './vault-state.ts';

export function questState(world: World, questId: string, hero: PlayerState = world.player): QuestState {
  const quest: QuestDef | undefined = world.content.quests.get(questId);
  const index: number | undefined = hero.quests[questId];
  if (quest === undefined || index === undefined) return 'locked';
  return index >= quest.objectives.length ? 'done' : 'active';
}

export function objectiveState(world: World, questId: string, objectiveId: string, hero: PlayerState = world.player): ObjectiveState {
  const quest: QuestDef | undefined = world.content.quests.get(questId);
  const index: number | undefined = hero.quests[questId];
  const position: number = quest?.objectives.findIndex((objective: ObjectiveDef): boolean => objective.id === objectiveId) ?? -1;
  if (index === undefined || position < 0 || index < position) return 'pending';
  return index === position ? 'current' : 'done';
}

export function defeated(world: World, monsterId: string, hero: PlayerState = world.player): boolean {
  const flag: string | undefined = world.content.monsters.get(monsterId)?.boss?.firstKill?.flag;
  return flag !== undefined && hero.flags[flag] !== undefined;
}

export function restraintOf(world: World, hero: PlayerState = world.player): number {
  const marks: number = world.content.world.restraint.filter((mark: RestraintMark): boolean => mark.when.every((condition: Condition): boolean => holds(world, condition, hero))).length;
  return hero.tally.restraint + marks;
}

export function freeBagSlots(hero: PlayerState): number {
  return hero.inventory.filter((item: ItemInstance | null): boolean => item === null).length;
}

export function unidentifiedInBag(hero: PlayerState): number {
  return hero.inventory.filter((item: ItemInstance | null): boolean => item !== null && isUnidentified(item)).length;
}

export function holds(world: World, condition: Condition, hero: PlayerState = world.player): boolean {
  let held: boolean;
  switch (condition.type) {
    case 'quest':
      held = questState(world, condition.quest, hero) === condition.is;
      break;
    case 'objective':
      held = objectiveState(world, condition.quest, condition.objective, hero) === condition.is;
      break;
    case 'flag':
      held = condition.is === null ? hero.flags[condition.flag] !== undefined : hero.flags[condition.flag] === condition.is;
      break;
    case 'shore':
      held = shoreDepth(world) >= condition.depth;
      break;
    case 'hero':
      held = hero.hero === condition.is;
      break;
    case 'level':
      held = hero.level >= condition.atLeast;
      break;
    case 'visited':
      held = hero.visited.includes(condition.zone);
      break;
    case 'zone':
      held = world.zone.id === condition.is;
      break;
    case 'heard':
      held = hero.heard.includes(condition.id);
      break;
    case 'defeated':
      held = defeated(world, condition.monster, hero);
      break;
    case 'restraint':
      held = restraintOf(world, hero) >= condition.atLeast;
      break;
    case 'gold':
      held = hero.gold >= condition.atLeast;
      break;
    case 'bag':
      held = freeBagSlots(hero) <= condition.freeAtMost;
      break;
    case 'unidentified':
      held = unidentifiedInBag(hero) >= condition.atLeast;
      break;
    case 'vault': {
      const vault: VaultLock | null = zoneVault(world.zone);
      held = vault !== null && (condition.form === null || condition.form === vault.form) && (condition.is === null || condition.is === vaultState(world, vault, hero));
      break;
    }
  }
  return held !== condition.not;
}

export function allHold(world: World, conditions: readonly Condition[], hero: PlayerState = world.player): boolean {
  return conditions.every((condition: Condition): boolean => holds(world, condition, hero));
}
