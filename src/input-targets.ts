import type { Vector2 } from 'three';
import type { PlaceRef } from '../sim/content/markers.ts';
import type { ZoneExit } from '../sim/content/types.ts';
import type { Vec2 } from '../sim/math.ts';
import type { Cache } from '../sim/world/caches.ts';
import { cacheNear } from '../sim/world/caches.ts';
import { exitShown, exitUnder } from '../sim/world/exits.ts';
import { aimedItem } from '../sim/world/finds.ts';
import { chestNear } from '../sim/world/moment-chest.ts';
import type { PortalEnd } from '../sim/world/portal-types.ts';
import { portalEndHere, portalNear } from '../sim/world/portal.ts';
import type { Station } from '../sim/world/trade.ts';
import { stationNear } from '../sim/world/trade.ts';
import type { GroundItem, MomentState, World } from '../sim/world/types.ts';
import { waypointAt } from '../sim/world/waypoints.ts';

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

export function createGroundTargets(world: World, pointer: Vector2, hooks: GroundTargetHooks, blocked: () => boolean): GroundTargets {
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
      return stationNear(world, ground) ?? cacheNear(world, ground);
    },
  };
}
