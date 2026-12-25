import type { Condition } from '../content/condition-types.ts';
import type { StrikeArea } from '../content/moment-types.ts';
import type { ObjectiveDef, PathObjective, QuestDef, ZoneDef, ZoneExit, ZoneNpc, ZonePack, ZoneWaypoint } from '../content/types.ts';
import { objectivePaths } from '../content/road.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { inSentence } from '../name-text.ts';
import { t } from '../text/translate.ts';
import { allHold } from './conditions.ts';
import { isLeaving } from './dialogue.ts';
import { exitAllowed } from './exits.ts';
import { fightZones, MOMENTS, nearestFight, strikeGround } from './moments.ts';
import { activeQuests, currentObjective } from './quests.ts';
import type { MomentState, MonsterState, NpcState, World, WorldEvent } from './types.ts';

export type ObjectiveTargetKind = 'person' | 'exit' | 'waypoint' | 'monster' | 'spot' | 'moment';

type ObjectiveLocation =
  | { readonly kind: Exclude<ObjectiveTargetKind, 'moment'> }
  | { readonly kind: 'moment'; readonly phase: MomentState['phase']; readonly settling: boolean; readonly chest: boolean };

interface TargetPosition {
  readonly pos: Vec2;
  readonly radius: number;
  readonly name: string;
}

export type ObjectiveTarget = ObjectiveLocation & TargetPosition & {
  readonly quest: QuestDef;
  readonly objective: ObjectiveDef;
  readonly zone: ZoneDef;
};

const MARK = {
  personRadius: 1.1,
  monsterRadius: 1.4,
} as const;

export const WAYPOINT_ROUTE = {
  savedZones: 2,
} as const;

function zonesWhere(world: World, has: (zone: ZoneDef) => boolean): string[] {
  return [...world.content.zones.values()].filter(has).map((zone: ZoneDef): string => zone.id);
}

function pathDestinations(world: World, objective: PathObjective): readonly string[] {
  let ids: readonly string[];
  switch (objective.type) {
    case 'reach':
      ids = [objective.zone];
      break;
    case 'talk':
      ids = zonesWhere(world, (zone: ZoneDef): boolean => zone.npcs.some((placement: ZoneNpc): boolean => placement.npc === objective.npc && allHold(world, placement.when)));
      break;
    case 'defeat':
      ids = zonesWhere(world, (zone: ZoneDef): boolean => zone.packs.some((pack: ZonePack): boolean => allHold(world, pack.when) && pack.members.some((member): boolean => member.monster === objective.monster)));
      break;
    case 'moment':
      ids = fightZones(world.content);
      break;
  }
  return ids;
}

function openPaths(world: World, objective: ObjectiveDef): readonly PathObjective[] {
  return objectivePaths(objective).filter((path: PathObjective): boolean => allHold(world, path.when));
}

export function meanwhileZone(world: World, objective: ObjectiveDef): string | null {
  return objective.meanwhile !== undefined && openPaths(world, objective).length === 0 ? objective.meanwhile : null;
}

export function awaitedLevel(world: World, objective: ObjectiveDef): number | null {
  if (meanwhileZone(world, objective) === null) return null;
  const gate: Condition | undefined = objective.when.find((entry: Condition): boolean => entry.type === 'level' && !entry.not && entry.atLeast > world.player.level);
  return gate?.type === 'level' ? gate.atLeast : null;
}

export function askedZones(world: World, objective: ObjectiveDef): readonly string[] {
  return objective.when.flatMap((entry: Condition): readonly string[] => (entry.type === 'zone' && !entry.not && entry.is !== world.zone.id ? [entry.is] : []));
}

function destinations(world: World, objective: ObjectiveDef): readonly string[] {
  const meanwhile: string | null = meanwhileZone(world, objective);
  if (meanwhile !== null) return [meanwhile];
  return [...askedZones(world, objective), ...openPaths(world, objective).flatMap((path: PathObjective): readonly string[] => pathDestinations(world, path))];
}

interface Route {
  readonly exit: ZoneExit;
  readonly zones: number;
}

function routeFrom(world: World, start: string, goals: readonly string[]): Route | null {
  if (goals.length === 0) return null;
  const first: Map<string, ZoneExit> = new Map<string, ZoneExit>();
  const steps: Map<string, number> = new Map<string, number>([[start, 0]]);
  const queue: string[] = [start];
  for (let index: number = 0; index < queue.length; index += 1) {
    const id: string = queue[index] ?? '';
    const zone: ZoneDef | undefined = id === world.zone.id ? world.zone : world.content.zones.get(id);
    if (zone === undefined) continue;
    const step: number = (steps.get(id) ?? 0) + 1;
    for (const exit of zone.exits) {
      if (steps.has(exit.to) || !exitAllowed(world, exit)) continue;
      steps.set(exit.to, step);
      first.set(exit.to, first.get(zone.id) ?? exit);
      queue.push(exit.to);
    }
  }
  for (const goal of goals) {
    const via: ZoneExit | undefined = goal === start ? undefined : first.get(goal);
    if (via !== undefined) return { exit: via, zones: steps.get(goal) ?? 0 };
  }
  return null;
}

function zonesFrom(world: World, start: string, goals: readonly string[]): number | null {
  if (goals.includes(start)) return 0;
  return routeFrom(world, start, goals)?.zones ?? null;
}

export function exitToward(world: World, goals: readonly string[]): ZoneExit | null {
  return routeFrom(world, world.zone.id, goals)?.exit ?? null;
}

export function waypointToward(world: World, goals: readonly string[]): ZoneDef | null {
  if (world.zone.waypoint === null) return null;
  const walk: number | null = zonesFrom(world, world.zone.id, goals);
  let best: ZoneDef | null = null;
  let bestZones: number = Number.POSITIVE_INFINITY;
  for (const id of world.player.waypoints) {
    const zone: ZoneDef | undefined = world.content.zones.get(id);
    if (zone === undefined || zone.id === world.zone.id || zone.waypoint === null) continue;
    const zones: number | null = zonesFrom(world, zone.id, goals);
    if (zones === null || zones >= bestZones) continue;
    best = zone;
    bestZones = zones;
  }
  if (best === null) return null;
  return walk === null || bestZones + WAYPOINT_ROUTE.savedZones <= walk ? best : null;
}

export type LocalTarget = ObjectiveLocation & TargetPosition & { readonly objective: PathObjective };

function momentTarget(world: World, moment: MomentState, objective: PathObjective): LocalTarget {
  const settling: boolean = moment.phase === 'dormant' && !moment.armed && distance(world.player.pos, moment.pos) < moment.def.radius * MOMENTS.wakeDepth;
  return { kind: 'moment', phase: moment.phase, settling, chest: moment.chest === 'closed', pos: moment.pos, radius: moment.def.radius, name: moment.def.name, objective };
}

function pathTarget(world: World, objective: PathObjective): LocalTarget | null {
  let target: LocalTarget | null = null;
  switch (objective.type) {
    case 'reach':
      if (world.zone.id === objective.zone) target = { kind: 'spot', pos: { x: objective.x, z: objective.z }, radius: objective.radius, name: world.zone.name, objective };
      break;
    case 'talk': {
      const person: NpcState | undefined = world.npcs.find((npc: NpcState): boolean => npc.def.id === objective.npc && !isLeaving(world, npc));
      if (person !== undefined) target = { kind: 'person', pos: person.pos, radius: MARK.personRadius, name: person.def.name, objective };
      break;
    }
    case 'defeat': {
      const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.alive && candidate.def.id === objective.monster);
      const pack: ZonePack | undefined = world.zone.packs.find((candidate: ZonePack): boolean => allHold(world, candidate.when) && candidate.members.some((member): boolean => member.monster === objective.monster));
      if (monster !== undefined) target = { kind: 'monster', pos: monster.pos, radius: MARK.monsterRadius, name: monster.def.name, objective };
      else if (pack !== undefined) target = { kind: 'spot', pos: { x: pack.x, z: pack.z }, radius: MARK.monsterRadius * 2, name: world.content.monsters.get(objective.monster)?.name ?? '', objective };
      break;
    }
    case 'moment': {
      const moment: MomentState | null = nearestFight(world);
      const ground: StrikeArea | null = strikeGround(world);
      if (moment !== null) target = momentTarget(world, moment, objective);
      else if (ground !== null) target = { kind: 'spot', pos: { x: ground.x, z: ground.z }, radius: ground.radius, name: world.zone.name, objective };
      break;
    }
  }
  return target;
}

function meanwhileTarget(world: World, objective: PathObjective): LocalTarget | null {
  const fight: MomentState | null = nearestFight(world);
  if (fight?.chest === 'closed') return momentTarget(world, fight, objective);
  return fight === null ? null : { kind: 'spot', pos: fight.pos, radius: fight.def.radius, name: world.zone.name, objective };
}

export function localTarget(world: World, objective: ObjectiveDef): LocalTarget | null {
  const only: PathObjective | undefined = objectivePaths(objective)[0];
  if (only !== undefined && meanwhileZone(world, objective) === world.zone.id) return meanwhileTarget(world, only);
  for (const path of openPaths(world, objective)) {
    const target: LocalTarget | null = pathTarget(world, path);
    if (target !== null) return target;
  }
  return null;
}

export function questTarget(world: World, quest: QuestDef): ObjectiveTarget | null {
  const objective: ObjectiveDef | null = currentObjective(world, quest);
  if (objective === null) return null;
  const here = localTarget(world, objective);
  if (here !== null) return { ...here, quest, zone: world.zone };
  const goals: readonly string[] = destinations(world, objective);
  const travel: ZoneDef | null = waypointToward(world, goals);
  const waypoint: ZoneWaypoint | null = world.zone.waypoint;
  if (travel !== null && waypoint !== null) return { kind: 'waypoint', pos: { x: waypoint.x, z: waypoint.z }, radius: waypoint.radius, quest, objective: openPaths(world, objective)[0] ?? objective, zone: world.zone, name: travel.name };
  const exit: ZoneExit | null = exitToward(world, goals);
  if (exit === null) return null;
  const to: string = world.content.zones.get(exit.to)?.name ?? '';
  return { kind: 'exit', pos: { x: exit.x, z: exit.z }, radius: exit.radius, quest, objective: openPaths(world, objective)[0] ?? objective, zone: world.zone, name: to };
}

function waitsElsewhere(world: World, quest: QuestDef): boolean {
  const objective: ObjectiveDef | null = currentObjective(world, quest);
  return objective !== null && askedZones(world, objective).length > 0;
}

function placesOf(world: World, quest: QuestDef): readonly string[] {
  const objective: ObjectiveDef | null = currentObjective(world, quest);
  return objective === null ? [] : destinations(world, objective);
}

function onTheRoad(quest: QuestDef): boolean {
  return quest.toward !== undefined;
}

function placedQuests(world: World): readonly QuestDef[] {
  const open: readonly QuestDef[] = activeQuests(world);
  const near: readonly QuestDef[] = open.filter((quest: QuestDef): boolean => !waitsElsewhere(world, quest));
  if (near.length === 0 || near.length === open.length) return open;
  return near.every((quest: QuestDef): boolean => placesOf(world, quest).length > 0) ? near : open;
}

export function pursuedQuests(world: World): readonly QuestDef[] {
  const placed: readonly QuestDef[] = placedQuests(world);
  const beforeTheRoad: readonly QuestDef[] = placed.slice(0, Math.max(placed.findIndex(onTheRoad), 0));
  if (!beforeTheRoad.some((quest: QuestDef): boolean => placesOf(world, quest).includes(world.zone.id))) return placed;
  return placed.filter((quest: QuestDef): boolean => !onTheRoad(quest));
}

export function objectiveTarget(world: World): ObjectiveTarget | null {
  for (const quest of pursuedQuests(world)) {
    const target: ObjectiveTarget | null = questTarget(world, quest);
    if (target !== null) return target;
  }
  return null;
}

export interface TargetSource {
  objective(world: World): ObjectiveTarget | null;
  quest(world: World, quest: QuestDef): ObjectiveTarget | null;
}

export const LIVE_TARGETS: TargetSource = { objective: objectiveTarget, quest: questTarget };

export interface FrameTargets extends TargetSource {
  renew(): void;
}

export function createFrameTargets(): FrameTargets {
  const quests: Map<string, ObjectiveTarget | null> = new Map<string, ObjectiveTarget | null>();
  let seen: World | null = null;
  let step: readonly WorldEvent[] | null = null;
  const quest = (world: World, def: QuestDef): ObjectiveTarget | null => {
    if (seen !== world || step !== world.events) {
      quests.clear();
      seen = world;
      step = world.events;
    }
    if (quests.has(def.id)) return quests.get(def.id) ?? null;
    const target: ObjectiveTarget | null = questTarget(world, def);
    quests.set(def.id, target);
    return target;
  };
  return {
    renew(): void {
      quests.clear();
      seen = null;
      step = null;
    },
    quest,
    objective(world: World): ObjectiveTarget | null {
      for (const def of pursuedQuests(world)) {
        const target: ObjectiveTarget | null = quest(world, def);
        if (target !== null) return target;
      }
      return null;
    },
  };
}

function namedAction(target: ObjectiveTarget): string {
  const name: string = inSentence(target.name);
  let line: string;
  switch (target.kind) {
    case 'person':
      line = t('Talk to {name}', { name });
      break;
    case 'monster':
      line = t('Defeat {name}', { name });
      break;
    case 'spot':
      line = target.objective.type === 'defeat' ? t('Find {name}', { name }) : t('Go to {name}', { name });
      break;
    case 'exit':
      line = t('Go to {name}', { name });
      break;
    case 'waypoint':
      line = t('Take the waypoint to {name}', { name });
      break;
    case 'moment':
      line = target.phase === 'awake' ? t('Defeat the echoes') : t('Watch where the lightning strikes');
      if (target.chest) line = t('Open the chest');
      else if (target.phase === 'dormant') line = target.settling ? t('Hold at the center until the echoes wake') : t('Move to the center of the circle to wake the echoes');
      break;
  }
  return line;
}

export function nextAction(target: ObjectiveTarget | null, written: string): string {
  if (target === null) return written;
  if (target.kind === 'moment') return namedAction(target);
  if ((target.kind === 'exit' || target.kind === 'waypoint') && target.name !== '') return namedAction(target);
  if (written !== '') return written;
  return target.name === '' ? '' : namedAction(target);
}

export function momentEntryCue(target: ObjectiveTarget | null): string | null {
  if (target?.kind !== 'moment') return null;
  if (target.phase === 'mark') return t('Lightning incoming');
  if (target.phase !== 'dormant') return null;
  return target.settling ? t('Hold at the center') : t('Move to the center');
}

export function writtenLine(world: World, objective: ObjectiveDef): string {
  return objective.waiting !== '' && openPaths(world, objective).length === 0 ? objective.waiting : objective.text;
}
