import type { NpcDef, NpcRoutine, ZoneNpc } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import type { Motion } from './types.ts';

export interface NpcRoutineState {
  readonly def: NpcRoutine;
  stop: number;
  remaining: number | null;
  action: string | null;
}

export interface NpcState {
  readonly id: number;
  readonly def: NpcDef;
  readonly placement: ZoneNpc;
  readonly pos: Vec2;
  readonly homeFacing: number;
  readonly routine: NpcRoutineState | null;
  facing: number;
  motion: Motion;
  gait: number;
  route: Vec2[];
  pace: number;
  fade: number;
}
