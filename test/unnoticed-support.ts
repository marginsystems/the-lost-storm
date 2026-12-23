import assert from 'node:assert/strict';
import { loadContent } from '../sim/content/content.ts';
import type { ObjectiveCondition, QuestCondition } from '../sim/content/condition-types.ts';
import type { Condition, Content, ObjectiveDef, ZoneCheckpoint, ZoneDef, ZoneExit, ZonePack } from '../sim/content/types.ts';
import type { Vec2 } from '../sim/math.ts';
import { allHold, holds } from '../sim/world/conditions.ts';
import { createWorld } from '../sim/world/create.ts';
import { stepWorld } from '../sim/world/step.ts';
import type { MonsterState, World, WorldEvent } from '../sim/world/types.ts';
import { enterZone } from '../sim/world/zones.ts';
import { progressAt } from './quest-support.ts';
import { shareOf } from './share-support.ts';

const SAFE = { seeds: [1, 2, 3], seconds: 1.2, dt: 1 / 60, parts: 4 } as const;

const content: Content = loadContent();

function worldAt(zone: ZoneDef, seed: number, progress: Record<string, number> | null): World {
  const world: World = createWorld(content, { seed, save: null });
  if (progress !== null) world.player.quests = { ...progress };
  enterZone(world, zone, { type: 'start' });
  world.events = [];
  return world;
}

function noticed(world: World, at: Vec2): boolean {
  world.player.pos = { x: at.x, z: at.z };
  let woke: boolean = false;
  for (let elapsed: number = 0; elapsed < SAFE.seconds; elapsed += SAFE.dt) {
    if (stepWorld(world, [], SAFE.dt).some((event: WorldEvent): boolean => event.type === 'aggro')) woke = true;
  }
  return woke;
}

function progresses(): readonly Record<string, number>[] {
  const distinct: Map<string, Record<string, number>> = new Map<string, Record<string, number>>();
  for (const quest of content.quests.values()) {
    quest.objectives.forEach((_objective: ObjectiveDef, index: number): void => {
      const progress: Record<string, number> = progressAt(content, quest, index);
      distinct.set(JSON.stringify(progress), progress);
    });
  }
  return [...distinct.values()];
}

function questConditions(value: unknown): readonly Condition[] {
  if (Array.isArray(value)) return value.flatMap(questConditions);
  if (typeof value !== 'object' || value === null) return [];
  if (isQuestCondition(value)) return [value];
  return Object.values(value).flatMap(questConditions);
}

function isQuestCondition(value: object): value is QuestCondition | ObjectiveCondition {
  return 'quest' in value && 'is' in value && 'type' in value && (value.type === 'quest' || value.type === 'objective');
}

interface Scene {
  readonly zone: ZoneDef;
  readonly progress: Record<string, number> | null;
  readonly open: readonly ZoneExit[];
}

function openExits(world: World): readonly ZoneExit[] {
  return world.zone.exits.filter((exit: ZoneExit): boolean => allHold(world, exit.requires));
}

function sceneKey(world: World, conditions: readonly Condition[]): string {
  const answers: string = conditions.map((condition: Condition): string => (holds(world, condition) ? '1' : '0')).join('');
  const monsters: readonly (readonly [string, number, number])[] = world.monsters.map((monster: MonsterState): readonly [string, number, number] => [monster.def.id, monster.pos.x, monster.pos.z]);
  return JSON.stringify([answers, openExits(world).map((exit: ZoneExit): string => exit.id), monsters]);
}

function scenesOf(zone: ZoneDef): readonly Scene[] {
  const conditions: readonly Condition[] = questConditions(zone);
  const changing: boolean = zone.packs.some((pack: ZonePack): boolean => pack.when.length > 0);
  const distinct: Map<string, Scene> = new Map<string, Scene>();
  for (const progress of [null, ...(changing ? progresses() : [])]) {
    const layouts: readonly World[] = SAFE.seeds.map((seed: number): World => worldAt(zone, seed, progress));
    const key: string = layouts.map((layout: World): string => sceneKey(layout, conditions)).join('\n');
    if (!distinct.has(key)) distinct.set(key, { zone, progress, open: openExits(layouts[0] ?? worldAt(zone, 1, progress)) });
  }
  return [...distinct.values()];
}

export function assertUnnoticed(part: 1 | 2 | 3 | 4): void {
  for (const { zone, progress, open } of shareOf([...content.zones.values()], part, SAFE.parts).flatMap(scenesOf)) {
    const safe: [string, Vec2, readonly string[]][] = [
      ['start', zone.playerStart, []],
      ...open.map((exit: ZoneExit): [string, Vec2, readonly string[]] => [`arrival ${exit.id}`, exit.arrival, [exit.to]]),
      ...zone.checkpoints.map((checkpoint: ZoneCheckpoint): [string, Vec2, readonly string[]] => [`checkpoint ${checkpoint.id}`, checkpoint, []]),
    ];
    if (zone.waypoint !== null) safe.push(['waypoint', zone.waypoint, []]);
    for (const [label, point, from] of safe) {
      for (const seed of SAFE.seeds) {
        const world: World = worldAt(zone, seed, progress);
        world.player.visited.push(...from);
        assert.equal(noticed(world, point), false, `${zone.id} ${label}, seed ${seed}, quests ${JSON.stringify(progress)}`);
      }
    }
  }
}
