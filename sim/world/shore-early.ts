import type { EarlyShore, VoidShore, ZoneEncounter, ZoneVoid } from '../content/story-types.ts';
import { allHold } from './conditions.ts';
import type { EncounterState, ShoreState, World } from './types.ts';

export const SHORE_COMES = { waits: 1.2, ahead: 1.5, stray: 8, findWaits: 2.6, findAhead: 7 } as const;

export function shoreBelongs(world: World): boolean {
  const rules: VoidShore | null = world.zone.void?.shore ?? null;
  return rules !== null && (allHold(world, rules.when) || (rules.early !== null && allHold(world, rules.early.when)));
}

function earlyHolds(world: World, rules: VoidShore): boolean {
  return rules.early !== null && allHold(world, rules.early.when);
}

export function shoreComes(world: World, rules: VoidShore): boolean {
  return earlyHolds(world, rules) && rules.early !== null && world.voidWalked < rules.early.after && world.voidWaited >= SHORE_COMES.waits;
}

export function shoreDue(world: World, rules: VoidShore): boolean {
  if (allHold(world, rules.when)) return true;
  return earlyHolds(world, rules) && rules.early !== null && (world.voidWalked >= rules.early.after || shoreComes(world, rules));
}

export function findComes(world: World, rules: VoidShore | null): boolean {
  return rules !== null && world.shore !== null && world.voidWaited >= SHORE_COMES.findWaits && earlyHolds(world, rules);
}

function settledOnShore(world: World, rules: ZoneVoid): boolean {
  return rules.encounters.some((met: ZoneEncounter): boolean => met.shoreAt !== null && world.encounters.some((state: EncounterState): boolean => state.id === met.id && state.pos !== null));
}

export function strayedFromShore(world: World, rules: ZoneVoid): boolean {
  const shore: ShoreState | null = world.shore;
  const early: EarlyShore | null = rules.shore?.early ?? null;
  if (shore === null || shore.returned || rules.shore === null || early === null || settledOnShore(world, rules)) return false;
  const dx: number = world.player.pos.x - shore.at.x;
  const dz: number = world.player.pos.z - shore.at.z;
  const out: number = -(dx * shore.facing.x + dz * shore.facing.z);
  const aside: number = rules.shore.room === null ? 0 : Math.abs(dx * shore.facing.z - dz * shore.facing.x) - rules.shore.room.half;
  return out > (shore.came === true ? SHORE_COMES.stray : rules.shore.ahead + early.stray) || aside > early.stray;
}
