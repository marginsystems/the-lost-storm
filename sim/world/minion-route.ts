import { distance, type ReadonlyVec2 } from '../math.ts';
import { lineWalkable, isWalkable, nearestWalkable, type NavGrid } from '../nav/grid.ts';
import { findPath } from '../nav/path.ts';
import type { MinionState } from './minion-types.ts';
import type { World } from './types.ts';

const ROUTING = { retry: 0.6, moved: 0.65, arrived: 0.05 } as const;

interface Route {
  readonly grid: NavGrid;
  readonly goal: ReadonlyVec2;
  readonly waypoint: ReadonlyVec2 | undefined;
  readonly until: number;
  readonly recall: number | null;
}

const routes = new WeakMap<MinionState, Route>();

export function minionWaypoint(world: World, fighter: MinionState, goal: ReadonlyVec2): ReadonlyVec2 | null {
  const { grid, time } = world;
  const from = fighter.pos;
  if (lineWalkable(grid, from, goal)) {
    routes.delete(fighter);
    return goal;
  }
  if (!isWalkable(grid, from.x, from.z)) return nearestWalkable(grid, from, fighter.def.radius * 2);
  const route = routes.get(fighter);
  if (route !== undefined && route.grid === grid && route.recall === fighter.recalledAt && time < route.until && distance(route.goal, goal) < ROUTING.moved) {
    if (route.waypoint === undefined) return null;
    if (distance(from, route.waypoint) > ROUTING.arrived && lineWalkable(grid, from, route.waypoint)) return route.waypoint;
  }
  const waypoint = findPath(grid, from, goal).find((point): boolean => distance(from, point) > ROUTING.arrived && lineWalkable(grid, from, point));
  routes.set(fighter, { grid, goal: { ...goal }, waypoint, until: time + ROUTING.retry, recall: fighter.recalledAt });
  return waypoint ?? null;
}
