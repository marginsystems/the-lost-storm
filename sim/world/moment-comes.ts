import { distance } from '../math.ts';
import type { MomentState, PlayerState, World } from './types.ts';

export const COMES = {
  stands: 5,
  lingers: 14,
  reach: 3,
  follows: 4,
  turnsBack: 8,
} as const;

export function looseReach(moment: MomentState): number {
  return Math.max(moment.def.radius * COMES.follows, (moment.closest ?? 0) + COMES.turnsBack);
}

function noticed(moment: MomentState, reach: number): boolean {
  return reach <= moment.def.radius * COMES.reach;
}

export function isLoose(moment: MomentState): boolean {
  return moment.loose === true;
}

function standsStill(player: PlayerState): boolean {
  return !player.moving && player.action === null && player.intent.type === 'idle';
}

export function noteReach(world: World, moment: MomentState): number {
  const reach: number = distance(world.player.pos, moment.pos);
  moment.closest = Math.min(moment.closest ?? reach, reach);
  return reach;
}

export function noteWait(world: World, moment: MomentState, dt: number): void {
  const reach: number = noteReach(world, moment);
  moment.stood = standsStill(world.player) && world.dialogue === null ? (moment.stood ?? 0) + dt : 0;
  moment.beside = noticed(moment, reach) ? (moment.beside ?? 0) + dt : 0;
}

export function comesOut(world: World, moment: MomentState): boolean {
  const near: boolean = noticed(moment, distance(world.player.pos, moment.pos));
  const stood: boolean = (moment.stood ?? 0) >= COMES.stands;
  return stood || (moment.phase === 'dormant' && near && (moment.beside ?? 0) >= COMES.lingers);
}

export function leftBehind(world: World, moment: MomentState): boolean {
  const reach: number = distance(world.player.pos, moment.pos);
  return !noticed(moment, reach) && reach - (moment.closest ?? reach) >= COMES.turnsBack;
}
