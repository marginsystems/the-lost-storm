import { loadContent } from '../sim/content/content.ts';
import type { Content, ZoneExit } from '../sim/content/types.ts';
import { kill } from '../sim/world/combat.ts';
import { floorOf } from '../sim/world/descent-path.ts';
import { stepBossPortals } from '../sim/world/portal.ts';
import { stepStair, takeStair } from '../sim/world/run-stair.ts';
import { setOut } from '../sim/world/run-table.ts';
import { isStair } from '../sim/world/stair-exit.ts';
import { stepWorld } from '../sim/world/step.ts';
import type { MonsterState, World, WorldEvent } from '../sim/world/types.ts';
import { must, worldIn } from './support.ts';

export const STAIR_CONTENT: Content = loadContent();
export const STAIR_GROUND: string = 'dam_of_hours';
export const STAIR_STEP: number = 1 / 60;

const OTHERS: readonly string[] = ['storm_rim', 'under_hall'];
const NORTH = { x: 0, z: -1 } as const;

export function atTable(best: number, seed: number = 5, reached: readonly string[] = [STAIR_GROUND, ...OTHERS]): World {
  const world: World = worldIn(STAIR_CONTENT, STAIR_CONTENT.world.town, seed);
  world.player.level = STAIR_CONTENT.runTable.minLevel;
  world.player.waypoints.push(...reached);
  world.run.bestDepth = best;
  world.run.clears = best;
  world.run.unlocked = best;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  return world;
}

export function onFloor(depth: number, seed: number = 5, reached: readonly string[] = [STAIR_GROUND, ...OTHERS]): World {
  const world: World = atTable(depth, seed, reached);
  setOut(world, { zone: STAIR_GROUND, depth, pins: [], route: { seed: 0, choices: [] } });
  return world;
}

export function stairOf(world: World): ZoneExit {
  return must(world.zone.exits.find(isStair), 'a stair');
}

export function idle(world: World, seconds: number = STAIR_STEP): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let spent: number = 0; spent < seconds; spent += STAIR_STEP) {
    if (world.player.alive) world.player.invulnerable = 1;
    events.push(...stepWorld(world, [], STAIR_STEP));
  }
  return events;
}

export function fellWarden(world: World, elapsed?: number): readonly WorldEvent[] {
  const trial = must(world.runTrial, 'a trial');
  const floor = must(floorOf(world.zone), 'a floor');
  const route = must(world.run.active?.route, 'a route');
  while (route.choices.length < floor.forks.length) route.choices.push(false);
  trial.progress = trial.goal;
  world.player.pos = { x: floor.middle, z: floor.arena - 1 };
  idle(world);
  const warden: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.id === trial.wardenId), 'a warden');
  if (elapsed !== undefined) world.run.elapsed = elapsed;
  world.events = [];
  kill(world, warden, NORTH);
  stepBossPortals(world);
  stepStair(world);
  return world.events.slice();
}

export function wardensInRow(world: World, count: number): readonly WorldEvent[] {
  let events: readonly WorldEvent[] = fellWarden(world);
  for (let row: number = 1; row < count; row += 1) {
    takeStair(world);
    events = fellWarden(world);
  }
  return events;
}
