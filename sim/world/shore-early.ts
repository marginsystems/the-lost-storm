import type { EarlyShore, VoidShore, ZoneEncounter, ZoneVoid } from '../content/story-types.ts';
import { allHold } from './conditions.ts';
import type { EncounterState, ShoreState, World } from './types.ts';

export function shoreBelongs(world: World): boolean {
  const rules: VoidShore | null = world.zone.void?.shore ?? null;
  return rules !== null && (allHold(world, rules.when) || (rules.early !== null && allHold(world, rules.early.when)));
}

export function shoreDue(world: World, rules: VoidShore): boolean {
  if (allHold(world, rules.when)) return true;
  const early: EarlyShore | null = rules.early;
  return early !== null && world.voidWalked >= early.after && allHold(world, early.when);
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
  const short: number = -(dx * shore.facing.x + dz * shore.facing.z) - rules.shore.ahead;
  const aside: number = rules.shore.room === null ? 0 : Math.abs(dx * shore.facing.z - dz * shore.facing.x) - rules.shore.room.half;
  return Math.max(short, aside) > early.stray;
}
