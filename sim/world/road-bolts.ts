import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { isWalkable } from '../nav/grid.ts';
import { findPath } from '../nav/path.ts';
import type { ObjectiveTarget } from './objective.ts';
import { objectiveTarget } from './objective.ts';
import { pathLength } from './stick.ts';
import type { MomentState, MonsterState, World } from './types.ts';

export const ROAD_BOLTS = {
  look: 0.25,
  first: 3,
  again: 3,
  onward: 1.8,
  calm: 1.5,
  slow: 7,
  patient: 5,
  enough: 12,
  ahead: 9,
  nearest: 4.5,
  pace: 0.5,
  close: 3.5,
  lost: 14,
  arrives: 8,
  fight: 18,
} as const;

export type RoadSight = (spot: Vec2) => boolean;

export interface RoadBolts {
  look: number;
  wait: number;
  leading: boolean;
  at: Vec2 | null;
  told: number;
}

export function createRoadBolts(): RoadBolts {
  return { look: 0, wait: ROAD_BOLTS.first, leading: false, at: null, told: 0 };
}

function busy(world: World): boolean {
  const { player } = world;
  if (!player.alive || world.dialogue !== null || world.wake !== null) return true;
  if (world.moments.some((moment: MomentState): boolean => moment.phase === 'awake' && distance(player.pos, moment.pos) < moment.def.radius)) return true;
  return world.monsters.some((monster: MonsterState): boolean => monster.alive && monster.aggro && distance(monster.pos, player.pos) <= ROAD_BOLTS.fight);
}

function leadsTo(world: World): Vec2 | null {
  const target: ObjectiveTarget | null = objectiveTarget(world);
  return target !== null && target.kind === 'exit' && target.objective.leads === true ? target.pos : null;
}

function everywhere(): boolean {
  return true;
}

function alongPath(start: Vec2, path: readonly Vec2[], reach: number): Vec2 | null {
  let from: Vec2 = start;
  let left: number = reach;
  for (const point of path) {
    const length: number = distance(from, point);
    if (length >= left) {
      const share: number = left / length;
      return { x: from.x + (point.x - from.x) * share, z: from.z + (point.z - from.z) * share };
    }
    left -= length;
    from = point;
  }
  return null;
}

export function roadAhead(world: World, goal: Vec2, sees: RoadSight): Vec2 | null {
  const { pos } = world.player;
  const path: readonly Vec2[] = findPath(world.grid, pos, goal);
  const furthest: Vec2 | null = alongPath(pos, path, ROAD_BOLTS.ahead);
  if (furthest === null || distance(furthest, goal) < ROAD_BOLTS.arrives) return null;
  let nearest: Vec2 | null = null;
  for (let reach: number = ROAD_BOLTS.ahead; reach >= ROAD_BOLTS.nearest; reach -= ROAD_BOLTS.pace) {
    const spot: Vec2 | null = alongPath(pos, path, reach);
    if (spot === null || distance(pos, spot) <= ROAD_BOLTS.close || !isWalkable(world.grid, spot.x, spot.z)) continue;
    if (sees(spot)) return spot;
    nearest = spot;
  }
  return nearest;
}

function wayLeft(world: World, from: Vec2, goal: Vec2): number {
  return pathLength(from, findPath(world.grid, from, goal));
}

function leftBehind(world: World, at: Vec2, goal: Vec2): boolean {
  const { pos } = world.player;
  return distance(pos, at) > ROAD_BOLTS.lost || wayLeft(world, pos, goal) < wayLeft(world, at, goal);
}

function forget(state: RoadBolts): void {
  state.at = null;
  state.told = 0;
}

export function stepRoadBolts(state: RoadBolts, world: World, dt: number, sees: RoadSight = everywhere): Vec2 | null {
  state.wait -= dt;
  state.look -= dt;
  if (state.look > 0) return null;
  state.look = ROAD_BOLTS.look;
  const goal: Vec2 | null = leadsTo(world);
  if (goal === null || !state.leading) {
    forget(state);
    state.leading = goal !== null;
    state.wait = ROAD_BOLTS.first;
    return null;
  }
  if (busy(world)) {
    state.wait = Math.max(state.wait, ROAD_BOLTS.calm);
    return null;
  }
  if (state.at !== null && distance(world.player.pos, state.at) <= ROAD_BOLTS.close) {
    forget(state);
    state.wait = Math.min(state.wait, ROAD_BOLTS.onward);
  }
  if (state.wait > 0) return null;
  if (state.at !== null && leftBehind(world, state.at, goal)) forget(state);
  const spot: Vec2 | null = state.at !== null && sees(state.at) ? state.at : roadAhead(world, goal, sees) ?? state.at;
  state.wait = state.told + 1 >= ROAD_BOLTS.patient ? ROAD_BOLTS.slow : ROAD_BOLTS.again;
  if (spot === null || state.told >= ROAD_BOLTS.enough) return null;
  state.at = spot;
  state.told += 1;
  return spot;
}
