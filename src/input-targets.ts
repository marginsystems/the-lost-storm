import type { Vector2 } from 'three';
import type { PlaceRef } from '../sim/content/markers.ts';
import type { PropDef, ZoneExit, ZoneProp } from '../sim/content/types.ts';
import { distance } from '../sim/math.ts';
import type { ReadonlyVec2, Vec2 } from '../sim/math.ts';
import type { Blocker } from '../sim/nav/grid.ts';
import { blockerGap, propOutlines } from '../sim/nav/grid.ts';
import type { Cache } from '../sim/world/caches.ts';
import { cacheNear } from '../sim/world/caches.ts';
import { exitShown, exitUnder } from '../sim/world/exits.ts';
import { aimedItem } from '../sim/world/finds.ts';
import { chestNear } from '../sim/world/moment-chest.ts';
import type { PortalEnd } from '../sim/world/portal-types.ts';
import { portalEndHere, portalNear } from '../sim/world/portal.ts';
import type { Station } from '../sim/world/trade.ts';
import { stationAt, stationNear } from '../sim/world/trade.ts';
import type { GroundItem, MomentState, World } from '../sim/world/types.ts';
import { waypointAt } from '../sim/world/waypoints.ts';
import type { GroundAtHeight } from './vault-pick.ts';

export interface GroundTargetHooks {
  placeAt(pointer: Vector2): PlaceRef | null;
  portalUnder?(pointer: Vector2): boolean;
  wayComing?(exit: string): boolean;
  extraGround?(): readonly GroundItem[];
  readonly unseen?: (ground: GroundItem) => boolean;
}

export interface GroundTargets {
  exitAt(ground: Vec2 | null): ZoneExit | null;
  placeHere(): PlaceRef | null;
  placedExit(place: PlaceRef | null): ZoneExit | null;
  itemAt(ground: Vec2 | null): GroundItem | null;
  onWaypointMark(ground: Vec2 | null): boolean;
  chestAt(ground: Vec2 | null): MomentState | null;
  portalAt(ground: Vec2 | null, place: PlaceRef | null): PortalEnd | null;
  stationAt(ground: Vec2 | null): Station | Cache | null;
}

const MAX_TABLE_PROJECTION: number = 6;

interface Tabletop {
  readonly index: number;
  readonly candles: ZoneProp;
  readonly outlines: readonly Blocker[];
}

function descentTable(world: World): Tabletop | null {
  const props: readonly ZoneProp[] = world.zone.props;
  const index: number = props.findIndex((prop: ZoneProp): boolean => prop.prop === 'descent_table');
  const candles: ZoneProp | undefined = props[index];
  if (candles === undefined) return null;
  for (const table of props) {
    if (table.prop !== 'table_long') continue;
    const def: PropDef | undefined = world.content.props.get(table.prop);
    if (def === undefined) continue;
    const outlines: Blocker[] = propOutlines(def, table.x, table.z, table.rotationDegrees);
    if (outlines.some((shape: Blocker): boolean => blockerGap(shape, candles.x, candles.z) <= 0)) return { index, candles, outlines };
  }
  return null;
}

export function createGroundTargets(world: World, pointer: Vector2, hooks: GroundTargetHooks, blocked: () => boolean, atHeight?: GroundAtHeight): GroundTargets {
  let props: readonly ZoneProp[] | null = null;
  let table: Tabletop | null = null;
  const onTable = (ground: Vec2): Station | null => {
    if (atHeight === undefined) return null;
    if (props !== world.zone.props) {
      props = world.zone.props;
      table = descentTable(world);
    }
    if (table === null || distance(ground, table.candles) > MAX_TABLE_PROJECTION) return null;
    const station: Station | null = stationAt(world, table.index);
    if (station === null) return null;
    const top: ReadonlyVec2 | null = atHeight(station.placed.y);
    if (top !== null && table.outlines.some((shape: Blocker): boolean => blockerGap(shape, top.x, top.z) <= 0)) return station;
    const candles: ReadonlyVec2 | null = atHeight(station.placed.y + station.def.height / 2);
    return candles !== null && distance(candles, station.placed) <= world.content.player.radius ? station : null;
  };
  return {
    exitAt(ground: Vec2 | null): ZoneExit | null {
      if (ground === null || blocked()) return null;
      const exit: ZoneExit | null = exitUnder(world, ground);
      return exit === null || hooks.wayComing?.(exit.id) === true ? null : exit;
    },
    placeHere(): PlaceRef | null {
      return !blocked() ? hooks.placeAt(pointer) : null;
    },
    placedExit(place: PlaceRef | null): ZoneExit | null {
      if (place === null || place.type !== 'exit') return null;
      return world.zone.exits.find((exit: ZoneExit): boolean => exit.id === place.exit && exitShown(world, exit)) ?? null;
    },
    itemAt(ground: Vec2 | null): GroundItem | null {
      if (ground === null || blocked()) return null;
      const aimed: GroundItem | null = aimedItem(world, ground, hooks.extraGround?.());
      return aimed === null || hooks.unseen?.(aimed) === true ? null : aimed;
    },
    onWaypointMark(ground: Vec2 | null): boolean {
      const waypoint = world.zone.waypoint;
      if (ground === null || waypoint === null || blocked()) return false;
      return waypointAt(world, ground);
    },
    chestAt(ground: Vec2 | null): MomentState | null {
      if (ground === null || blocked()) return null;
      return chestNear(world, ground);
    },
    portalAt(ground: Vec2 | null, place: PlaceRef | null): PortalEnd | null {
      if (blocked()) return null;
      if (place?.type === 'portal') return portalEndHere(world);
      const near: PortalEnd | null = ground === null ? null : portalNear(world, ground);
      if (near !== null) return near;
      return hooks.portalUnder?.(pointer) === true ? portalEndHere(world) : null;
    },
    stationAt(ground: Vec2 | null): Station | Cache | null {
      if (ground === null || blocked()) return null;
      return stationNear(world, ground) ?? cacheNear(world, ground) ?? onTable(ground);
    },
  };
}
