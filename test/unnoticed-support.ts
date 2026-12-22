import assert from 'node:assert/strict';
import { loadContent } from '../sim/content/content.ts';
import type { Content, ObjectiveDef, QuestDef, ZoneCheckpoint, ZoneDef, ZoneExit, ZonePack } from '../sim/content/types.ts';
import type { Vec2 } from '../sim/math.ts';
import { allHold } from '../sim/world/conditions.ts';
import { createWorld } from '../sim/world/create.ts';
import { stepWorld } from '../sim/world/step.ts';
import type { World, WorldEvent } from '../sim/world/types.ts';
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

interface Scene {
  readonly zone: ZoneDef;
  readonly progress: Record<string, number> | null;
}

function stages(): readonly World[] {
  return [...content.quests.values()].flatMap((quest: QuestDef): readonly World[] => quest.objectives.map((_objective: ObjectiveDef, index: number): World => {
    const stage: World = createWorld(content, { seed: 1, save: null });
    stage.player.quests = progressAt(content, quest, index);
    return stage;
  }));
}

function scenes(): readonly Scene[] {
  const reached: readonly World[] = stages();
  return [...content.zones.values()].flatMap((zone: ZoneDef): readonly Scene[] => {
    const changed: readonly World[] = reached.filter((stage: World): boolean => zone.packs.some((pack: ZonePack): boolean => pack.when.length > 0 && allHold(stage, pack.when)));
    const progress: readonly Scene['progress'][] = [null, ...changed.map((stage: World): Record<string, number> => stage.player.quests)];
    return progress.map((quests: Scene['progress']): Scene => ({ zone, progress: quests }));
  });
}

export function assertUnnoticed(part: 1 | 2 | 3 | 4): void {
  for (const { zone, progress } of shareOf(scenes(), part, SAFE.parts)) {
    const probe: World = worldAt(zone, 1, progress);
    const safe: [string, Vec2, readonly string[]][] = [
      ['start', zone.playerStart, []],
      ...zone.exits.filter((exit: ZoneExit): boolean => allHold(probe, exit.requires)).map((exit: ZoneExit): [string, Vec2, readonly string[]] => [`arrival ${exit.id}`, exit.arrival, [exit.to]]),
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
