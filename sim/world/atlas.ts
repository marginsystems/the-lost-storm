import { actOf } from '../content/atlas.ts';
import type { ActDef, AtlasRoad, Content, MapPlace, MonsterDef, PackMember, ZoneDef, ZoneExit, ZonePack } from '../content/types.ts';
import { allHold } from './conditions.ts';
import { exitAllowed } from './exits.ts';
import type { World } from './types.ts';
import { canTeleport } from './waypoints.ts';

export type ZoneMark = 'town' | 'wild' | 'boss' | 'void';
export type PlaceState = 'here' | 'visited' | 'reachable' | 'locked' | 'unknown';
export type RoadState = 'open' | 'locked' | 'hidden';

interface Way {
  readonly open: boolean;
  readonly hidden: boolean;
}

export function zoneMark(content: Content, zone: ZoneDef): ZoneMark {
  switch (zone.kind) {
    case 'town':
      return 'town';
    case 'void':
      return 'void';
    case 'wild':
      break;
  }
  const rules = (member: PackMember): boolean => {
    const monster: MonsterDef | undefined = content.monsters.get(member.monster);
    return monster !== undefined && monster.boss !== null;
  };
  return zone.packs.some((pack: ZonePack): boolean => pack.members.some(rules)) ? 'boss' : 'wild';
}

function knownWays(world: World, from: string, to: string): Way[] {
  const zone: ZoneDef | undefined = world.content.zones.get(from);
  if (zone === undefined || !world.player.visited.includes(from)) return [];
  return zone.exits
    .filter((exit: ZoneExit): boolean => exit.to === to)
    .map((exit: ZoneExit): Way => ({ open: exitAllowed(world, exit), hidden: exit.hiddenWhenLocked }))
    .filter((way: Way): boolean => way.open || !way.hidden);
}

function summed(ways: readonly Way[]): RoadState {
  if (ways.length === 0) return 'hidden';
  return ways.some((way: Way): boolean => way.open) ? 'open' : 'locked';
}

export function placeShown(world: World, place: MapPlace): boolean {
  return allHold(world, place.when);
}

export function shownPlaces(world: World, places: readonly MapPlace[]): MapPlace[] {
  return places.filter((place: MapPlace): boolean => placeShown(world, place));
}

export function shownActs(world: World): ActDef[] {
  const current: ActDef | undefined = actOf(world.content, world.zone.id);
  return world.content.world.acts.filter(
    (act: ActDef): boolean =>
      act === current ||
      shownPlaces(world, act.atlas.places).length > 0 ||
      act.atlas.places.some((place: MapPlace): boolean => world.player.visited.includes(place.zone) || world.player.waypoints.includes(place.zone)),
  );
}

export function actHasTeleport(world: World, act: ActDef): boolean {
  return shownPlaces(world, act.atlas.places).some((place: MapPlace): boolean => canTeleport(world, place.zone));
}

export function anyTeleportTarget(world: World): boolean {
  return shownActs(world).some((act: ActDef): boolean => actHasTeleport(world, act));
}

export function roadWalked(world: World, road: AtlasRoad): boolean {
  return world.player.visited.includes(road.from) && world.player.visited.includes(road.to);
}

export function roadState(world: World, road: AtlasRoad): RoadState {
  return summed([...knownWays(world, road.from, road.to), ...knownWays(world, road.to, road.from)]);
}

export function placeState(world: World, zoneId: string): PlaceState {
  if (zoneId === world.zone.id) return 'here';
  if (world.player.visited.includes(zoneId)) return 'visited';
  const state: RoadState = summed(world.player.visited.flatMap((from: string): Way[] => knownWays(world, from, zoneId)));
  if (state === 'open') return 'reachable';
  return state === 'locked' ? 'locked' : 'unknown';
}
