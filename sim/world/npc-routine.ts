import type { NpcStop } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { DEGREES_TO_RADIANS, distance } from '../math.ts';
import type { NavGrid } from '../nav/grid.ts';
import { findPath } from '../nav/path.ts';
import type { NpcRoutineState, NpcState } from './npc-types.ts';

const ROUTINE = { atStop: 0.01 } as const;

export function stepNpcRoutine(grid: NavGrid, npc: NpcState, routine: NpcRoutineState, dt: number): void {
  if (dt <= 0) {
    routine.action = null;
    return;
  }
  if (npc.route.length > 0) return;
  const stop: NpcStop | undefined = routine.def.stops[routine.stop];
  if (stop === undefined) return;
  const atStop: boolean = distance(npc.pos, stop) < ROUTINE.atStop;
  if (routine.remaining !== null) {
    routine.remaining -= dt;
    if (routine.remaining <= 0) {
      routine.stop = (routine.stop + 1) % routine.def.stops.length;
      routine.remaining = null;
      routine.action = null;
      return;
    }
  } else {
    if (!atStop) {
      const route: Vec2[] = findPath(grid, npc.pos, stop);
      const end: Vec2 | undefined = route.at(-1);
      if (end !== undefined && distance(end, stop) < ROUTINE.atStop) {
        npc.route = route;
        npc.pace = routine.def.pace;
        return;
      }
    }
    routine.remaining = stop.wait;
    npc.pace = 0;
  }
  if (atStop) {
    npc.facing = stop.facingDegrees * DEGREES_TO_RADIANS;
    routine.action = stop.action;
  }
}
