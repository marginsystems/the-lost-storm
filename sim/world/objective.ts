import type { StrikeArea } from '../content/moment-types.ts';
import type { ObjectiveDef, PathObjective, QuestDef, ZoneDef, ZoneExit, ZoneNpc, ZonePack } from '../content/types.ts';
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

export type ObjectiveTargetKind = 'person' | 'exit' | 'monster' | 'spot' | 'moment';

type ObjectiveLocation =
  | { readonly kind: Exclude<ObjectiveTargetKind, 'moment'> }
  | { readonly kind: 'moment'; readonly phase: MomentState['phase']; readonly settling: boolean };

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

function destinations(world: World, objective: ObjectiveDef): readonly string[] {
  return openPaths(world, objective).flatMap((path: PathObjective): readonly string[] => pathDestinations(world, path));
}

export function exitToward(world: World, goals: readonly string[]): ZoneExit | null {
  if (goals.length === 0) return null;
  const first: Map<string, ZoneExit> = new Map<string, ZoneExit>();
  const queue: string[] = [world.zone.id];
  const reached: Set<string> = new Set<string>(queue);
  for (let index: number = 0; index < queue.length; index += 1) {
    const id: string = queue[index] ?? '';
    const zone: ZoneDef | undefined = id === world.zone.id ? world.zone : world.content.zones.get(id);
    if (zone === undefined) continue;
    for (const exit of zone.exits) {
      if (reached.has(exit.to) || !exitAllowed(world, exit)) continue;
      reached.add(exit.to);
      const via: ZoneExit | undefined = first.get(zone.id) ?? exit;
      first.set(exit.to, via);
      queue.push(exit.to);
    }
  }
  for (const goal of goals) {
    const via: ZoneExit | undefined = first.get(goal);
    if (via !== undefined) return via;
  }
  return null;
}

type LocalTarget = ObjectiveLocation & TargetPosition & { readonly objective: PathObjective };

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
      if (moment !== null) {
        const settling: boolean = moment.phase === 'dormant' && !moment.armed && distance(world.player.pos, moment.pos) < moment.def.radius * MOMENTS.wakeDepth;
        target = { kind: 'moment', phase: moment.phase, settling, pos: moment.pos, radius: moment.def.radius, name: moment.def.name, objective };
      }
      else if (ground !== null) target = { kind: 'spot', pos: { x: ground.x, z: ground.z }, radius: ground.radius, name: world.zone.name, objective };
      break;
    }
  }
  return target;
}

function localTarget(world: World, objective: ObjectiveDef): LocalTarget | null {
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
  const exit: ZoneExit | null = exitToward(world, destinations(world, objective));
  if (exit === null) return null;
  const to: string = world.content.zones.get(exit.to)?.name ?? '';
  return { kind: 'exit', pos: { x: exit.x, z: exit.z }, radius: exit.radius, quest, objective: openPaths(world, objective)[0] ?? objective, zone: world.zone, name: to };
}

export function objectiveTarget(world: World): ObjectiveTarget | null {
  for (const quest of activeQuests(world)) {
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
      for (const def of activeQuests(world)) {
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
    case 'moment':
      line = target.phase === 'awake' ? t('Defeat the echoes') : t('Watch where the lightning strikes');
      if (target.phase === 'dormant') line = target.settling ? t('Hold at the center until the echoes wake') : t('Move to the center of the circle to wake the echoes');
      break;
  }
  return line;
}

export function nextAction(target: ObjectiveTarget | null, written: string): string {
  if (target === null) return written;
  if (target.kind === 'moment') return namedAction(target);
  if (target.kind === 'exit' && target.name !== '') return namedAction(target);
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
