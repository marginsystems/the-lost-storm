import { WIGHT, oathExpired } from './wight-oath.ts';
import { boonTouches } from '../boons.ts';
import type { Condition, ObjectiveDef, ObjectiveGift, PathObjective, QuestDef } from '../content/types.ts';
import { refreshHero } from './character.ts';
import { dropOnGround } from './ground.ts';
import { rollDrop } from './loot.ts';
import { objectivePaths } from '../content/road.ts';
import { distance } from '../math.ts';
import { allHold, defeated, questState } from './conditions.ts';
import { refreshNpcs } from './dialogue.ts';
import { spawnPacks } from './monsters.ts';
import { endedActs, reportEndedActs, writeFlags } from './flags.ts';
import { lootOwner, partyMembers } from './party.ts';
import type { ItemInstance, MonsterState, PlayerState, World, WorldEvent } from './types.ts';

export function currentObjective(world: World, quest: QuestDef, hero: PlayerState = world.player): ObjectiveDef | null {
  const index: number | undefined = hero.quests[quest.id];
  return index === undefined ? null : (quest.objectives[index] ?? null);
}

export function activeQuests(world: World, hero: PlayerState = world.player): QuestDef[] {
  return [...world.content.quests.values()].filter((quest: QuestDef): boolean => questState(world, quest.id, hero) === 'active');
}

function ready(world: World, quest: QuestDef, hero: PlayerState): boolean {
  return quest.requires.every((required: string): boolean => questState(world, required, hero) === 'done');
}

export function settleQuests(world: World, hero: PlayerState = world.player): void {
  const unready: Set<string> = new Set<string>([...world.content.quests.values()].filter((quest: QuestDef): boolean => hero.quests[quest.id] === 0 && !ready(world, quest, hero)).map((quest: QuestDef): string => quest.id));
  hero.quests = Object.fromEntries(Object.entries(hero.quests).filter(([id]: [string, number]): boolean => !unready.has(id)));
}

function closes(world: World, quest: QuestDef, hero: PlayerState): boolean {
  if (quest.id === WIGHT.quest && oathExpired(hero)) return true;
  const when: readonly Condition[] = quest.closes ?? [];
  return when.length > 0 && allHold(world, when, hero);
}

function close(world: World, quest: QuestDef, hero: PlayerState, from: number): void {
  hero.quests[quest.id] = quest.objectives.length;
  const skipped: Record<string, string> = {};
  for (const objective of quest.objectives.slice(from)) Object.assign(skipped, objective.sets);
  writeFlags(world, skipped, hero);
}

function closeQuests(world: World, hero: PlayerState): boolean {
  let closed: boolean = false;
  for (const quest of world.content.quests.values()) {
    const from: number | undefined = hero.quests[quest.id];
    if (from === undefined || from >= quest.objectives.length || !closes(world, quest, hero)) continue;
    close(world, quest, hero, from);
    reward(world, quest, hero);
    closed = true;
  }
  return closed;
}

export function startQuests(world: World, hero: PlayerState = world.player): boolean {
  let any: boolean = closeQuests(world, hero);
  let started: boolean = true;
  while (started) {
    started = false;
    for (const quest of world.content.quests.values()) {
      if (hero.quests[quest.id] !== undefined) continue;
      if (!ready(world, quest, hero) || !allHold(world, quest.when, hero)) continue;
      started = true;
      any = true;
      if (closes(world, quest, hero)) {
        close(world, quest, hero, 0);
        continue;
      }
      hero.quests[quest.id] = 0;
      world.events.push({ type: 'quest_started', hero: hero.id, quest: quest.id });
    }
  }
  return any;
}

function give(world: World, quest: QuestDef, gift: ObjectiveGift | null, hero: PlayerState): void {
  if (gift === null) return;
  for (let given: number = 0; given < gift.items; given += 1) {
    const item: ItemInstance | null = rollDrop(world, hero.level, world.content.leaning ? null : gift.rarity, { kind: 'find', find: quest.id, zone: world.zone.id }, gift.rarity, hero);
    if (item !== null) dropOnGround(world, hero.pos, { kind: 'item', item }, lootOwner(world, hero)).kept = true;
  }
}

function reward(world: World, quest: QuestDef, hero: PlayerState): void {
  const last: ObjectiveDef | undefined = quest.objectives.at(-1);
  if (last === undefined || last.gift === null) return;
  world.events.push({ type: 'quest_advanced', hero: hero.id, quest: quest.id, objective: last.id });
  give(world, quest, last.gift, hero);
  world.events.push({ type: 'quest_completed', hero: hero.id, quest: quest.id });
}

function advance(world: World, quest: QuestDef, objective: ObjectiveDef, path: PathObjective, hero: PlayerState): void {
  const next: number = (hero.quests[quest.id] ?? 0) + 1;
  hero.quests[quest.id] = next;
  world.events.push({ type: 'quest_advanced', hero: hero.id, quest: quest.id, objective: objective.id });
  const pathChanged: boolean = path !== objective && writeFlags(world, path.sets, hero);
  const objectiveChanged: boolean = writeFlags(world, objective.sets, hero);
  const touched: boolean = (pathChanged && boonTouches(world.content, Object.keys(path.sets))) || (objectiveChanged && boonTouches(world.content, Object.keys(objective.sets)));
  if (touched) refreshHero(world, hero);
  if (path !== objective) give(world, quest, path.gift, hero);
  give(world, quest, objective.gift, hero);
  if (next >= quest.objectives.length) world.events.push({ type: 'quest_completed', hero: hero.id, quest: quest.id });
}

function died(world: World, events: readonly WorldEvent[], monsterId: string, hero: PlayerState): boolean {
  return events.some((event: WorldEvent): boolean => {
    if (event.type !== 'death' || event.team !== 'monster') return false;
    return world.monsters.some((monster: MonsterState): boolean => monster.id === event.actorId && monster.def.id === monsterId && (world.party === null || monster.credited.includes(hero.id)));
  });
}

function pathMet(world: World, objective: PathObjective, events: readonly WorldEvent[], hero: PlayerState): boolean {
  if (!allHold(world, objective.when, hero)) return false;
  let done: boolean;
  switch (objective.type) {
    case 'talk':
      done = events.some((event: WorldEvent): boolean => event.type === 'dialogue_closed' && event.heroes.includes(hero.id) && event.finished && !event.replay && event.npc === objective.npc && (objective.talk === null || event.talk === objective.talk));
      break;
    case 'reach':
      done = world.zone.id === objective.zone && hero.alive && distance(hero.pos, objective) <= objective.radius;
      break;
    case 'defeat':
      done = died(world, events, objective.monster, hero) || defeated(world, objective.monster, hero);
      break;
    case 'moment':
      done = events.some((event: WorldEvent): boolean => event.type === 'moment_ended' && event.outcome === 'resolved' && event.heroes.includes(hero.id));
      break;
  }
  return done;
}

function metPath(world: World, objective: ObjectiveDef, events: readonly WorldEvent[], hero: PlayerState): PathObjective | null {
  if (!allHold(world, objective.when, hero)) return null;
  return objectivePaths(objective).find((path: PathObjective): boolean => pathMet(world, path, events, hero)) ?? null;
}

function advanceQuests(world: World, events: readonly WorldEvent[], hero: PlayerState): boolean {
  const ended: ReadonlySet<string> = endedActs(world, hero);
  let changed: boolean = false;
  for (const quest of world.content.quests.values()) {
    const objective: ObjectiveDef | null = currentObjective(world, quest, hero);
    if (quest.id === WIGHT.quest && objective?.id === WIGHT.last && hero.hero !== WIGHT.form) continue;
    const path: PathObjective | null = objective === null ? null : metPath(world, objective, events, hero);
    if (objective === null || path === null) continue;
    advance(world, quest, objective, path, hero);
    changed = true;
  }
  if (!changed) return events.some((event: WorldEvent): boolean => (event.type === 'flags_changed' || event.type === 'level_up') && event.hero === hero.id) && startQuests(world, hero);
  reportEndedActs(world, ended, hero);
  startQuests(world, hero);
  return true;
}

export function stepQuests(world: World): void {
  const events: readonly WorldEvent[] = [...world.events];
  const changed: readonly boolean[] = partyMembers(world).map((hero: PlayerState): boolean => advanceQuests(world, events, hero));
  if (!changed.includes(true) && !events.some((event: WorldEvent): boolean => event.type === 'cache_opened' && event.note !== undefined)) return;
  refreshNpcs(world);
  spawnPacks(world);
}
