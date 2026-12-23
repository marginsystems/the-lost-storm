import type { AroundScatter, CliffScatter, Content, OpenScatter, PropDef, ScatterSize, ZoneCheckpoint, ZoneDef, ZoneExit, ZoneProp, ZoneScatter } from '../../sim/content/types.ts';
import { cliffRocks, cliffSpots } from '../../sim/nav/cliff-rocks.ts';
import type { CliffSpot } from '../../sim/nav/cliff-rocks.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { Blocker } from '../../sim/nav/grid.ts';
import { blockerGap, propBlockers, propOutlines } from '../../sim/nav/grid.ts';
import { convexHull } from '../../sim/nav/outline.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { edgeNoise, edgeRocks, propReach } from './zone-edge.ts';
import { barrierPieces, sizedProp } from '../../sim/nav/barrier.ts';

export const ZONE_SCATTER = {
  tries: 6,
  tuck: 0.12,
  ringPoints: 12,
  turn: Math.PI * 2,
  saltStep: 13,
  ankle: 0.15,
  placeMargin: 1.5,
  boundsSlack: 1e-6,
} as const;

export interface ScatterStone {
  readonly prop: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly size: number;
}

const DEGREES_PER_RADIAN: number = 180 / Math.PI;

function floorAt(zone: ZoneDef, x: number, z: number): boolean {
  return isFloorCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize));
}

function nearExit(exits: readonly ZoneExit[], x: number, z: number): boolean {
  return exits.some((exit: ZoneExit): boolean => Math.hypot(exit.x - x, exit.z - z) < exit.radius);
}

function nearPlace(zone: ZoneDef, x: number, z: number): boolean {
  if (nearExit(zone.exits, x, z)) return true;
  const margin: number = ZONE_SCATTER.placeMargin;
  const waypoint: boolean = zone.waypoint !== null && Math.hypot(zone.waypoint.x - x, zone.waypoint.z - z) < zone.waypoint.radius + margin;
  return waypoint || zone.checkpoints.some((checkpoint: ZoneCheckpoint): boolean => Math.hypot(checkpoint.x - x, checkpoint.z - z) < checkpoint.radius + margin);
}

interface Obstacle {
  readonly blocker: Blocker;
  readonly left: number;
  readonly right: number;
  readonly near: number;
  readonly far: number;
}

function obstacleOf(blocker: Blocker): Obstacle {
  const points: readonly ReadonlyVec2[] = blocker.kind === 'outline' ? blocker.outline : [blocker.from, blocker.to];
  const reach: number = ZONE_SCATTER.boundsSlack + (blocker.kind === 'outline' ? 0 : blocker.radius);
  const xs: readonly number[] = points.map((point: ReadonlyVec2): number => point.x);
  const zs: readonly number[] = points.map((point: ReadonlyVec2): number => point.z);
  return { blocker, left: Math.min(...xs) - reach, right: Math.max(...xs) + reach, near: Math.min(...zs) - reach, far: Math.max(...zs) + reach };
}

function clearOf(obstacles: readonly Obstacle[], x: number, z: number, clear: number): boolean {
  const reach: number = Math.max(0, clear);
  return obstacles.every(({ blocker, left, right, near, far }: Obstacle): boolean => x < left - reach || x > right + reach || z < near - reach || z > far + reach || blockerGap(blocker, x, z) >= clear);
}

function zoneObstacles(content: Content, zone: ZoneDef): Obstacle[] {
  const blockers: Blocker[] = [];
  for (const placed of zone.props) {
    const def: PropDef | undefined = content.props.get(placed.prop);
    if (def !== undefined) blockers.push(...propBlockers(def, placed.x, placed.z, placed.rotationDegrees));
  }
  for (const rock of edgeRocks(content, zone)) {
    const def: PropDef | undefined = content.props.get(rock.prop);
    if (def !== undefined) blockers.push(...propBlockers(def, rock.x, rock.z, rock.yaw * DEGREES_PER_RADIAN));
  }
  for (const piece of barrierPieces(zone, content.props)) {
    const def: PropDef | undefined = content.props.get(piece.prop);
    if (def !== undefined) blockers.push(...propBlockers(sizedProp(def, piece.size), piece.x, piece.z, piece.rotationDegrees));
  }
  for (const rock of cliffRocks(zone, content.props)) {
    const def: PropDef | undefined = content.props.get(rock.prop);
    if (def !== undefined) blockers.push(...propBlockers(sizedProp(def, rock.size), rock.x, rock.z, rock.rotationDegrees));
  }
  return blockers.map(obstacleOf);
}

function sized(size: ScatterSize, amount: number): number {
  return size.least + (size.most - size.least) * amount;
}

function picked(props: readonly string[], amount: number): string | undefined {
  return props[Math.min(props.length - 1, Math.floor(amount * props.length))];
}

function shunned(zone: ZoneDef, rule: OpenScatter): readonly ReadonlyVec2[] {
  return zone.props.filter((placed: ZoneProp): boolean => rule.avoids?.props.includes(placed.prop) === true);
}

function openStones(zone: ZoneDef, rule: OpenScatter, obstacles: readonly Obstacle[], salt: number): ScatterStone[] {
  const width: number = zoneColumns(zone) * zone.cellSize;
  const depth: number = zoneRows(zone) * zone.cellSize;
  const stones: ScatterStone[] = [];
  const kept: readonly ReadonlyVec2[] = shunned(zone, rule);
  const reachOut: number = rule.avoids?.reach ?? 0;
  const welcome = (x: number, z: number): boolean => floorAt(zone, x, z) && !nearPlace(zone, x, z) && kept.every((place: ReadonlyVec2): boolean => Math.hypot(place.x - x, place.z - z) >= reachOut) && clearOf(obstacles, x, z, rule.clear);
  for (let index: number = 0; index < rule.count; index += 1) {
    for (let attempt: number = 0; attempt < ZONE_SCATTER.tries; attempt += 1) {
      const centreX: number = edgeNoise(index, attempt, salt) * width;
      const centreZ: number = edgeNoise(attempt + 31, index, salt + 1) * depth;
      if (!welcome(centreX, centreZ)) continue;
      for (let member: number = 0; member < rule.clump; member += 1) {
        const angle: number = edgeNoise(index + member, attempt + 41, salt + 5) * ZONE_SCATTER.turn;
        const reach: number = member === 0 ? 0 : Math.sqrt(edgeNoise(member, index + 43, salt + 6)) * rule.spread;
        const x: number = centreX + Math.cos(angle) * reach;
        const z: number = centreZ + Math.sin(angle) * reach;
        if (!welcome(x, z)) continue;
        const prop: string | undefined = picked(rule.props, edgeNoise(index + member * 3, attempt + 7, salt + 2));
        if (prop !== undefined) stones.push({ prop, x, z, yaw: edgeNoise(index + 5, member, salt + 3) * ZONE_SCATTER.turn, size: sized(rule.size, edgeNoise(member + attempt, index + 9, salt + 4)) });
      }
      break;
    }
  }
  return stones;
}

function ringOf(def: PropDef, placed: ZoneProp): readonly ReadonlyVec2[] {
  const corners: ReadonlyVec2[] = propOutlines(def, placed.x, placed.z, placed.rotationDegrees).flatMap((outline: Blocker): readonly ReadonlyVec2[] => (outline.kind === 'outline' ? outline.outline : []));
  if (corners.length >= 3) return convexHull(corners);
  const reach: number = propReach(def);
  return Array.from({ length: ZONE_SCATTER.ringPoints }, (_: unknown, index: number): ReadonlyVec2 => {
    const angle: number = (index / ZONE_SCATTER.ringPoints) * ZONE_SCATTER.turn;
    return { x: placed.x + Math.cos(angle) * reach, z: placed.z + Math.sin(angle) * reach };
  });
}

function aroundStones(content: Content, zone: ZoneDef, rule: AroundScatter, obstacles: readonly Obstacle[], salt: number): ScatterStone[] {
  const stones: ScatterStone[] = [];
  zone.props.forEach((placed: ZoneProp, anchor: number): void => {
    const def: PropDef | undefined = content.props.get(placed.prop);
    if (def === undefined || !rule.anchors.includes(placed.prop)) return;
    const ring: readonly ReadonlyVec2[] = ringOf(def, placed);
    for (let index: number = 0; index < rule.each; index += 1) {
      const along: number = edgeNoise(anchor, index, salt) * ring.length;
      const from: ReadonlyVec2 | undefined = ring[Math.floor(along) % ring.length];
      const to: ReadonlyVec2 | undefined = ring[(Math.floor(along) + 1) % ring.length];
      if (from === undefined || to === undefined) continue;
      const share: number = along - Math.floor(along);
      const edgeX: number = from.x + (to.x - from.x) * share;
      const edgeZ: number = from.z + (to.z - from.z) * share;
      const awayX: number = edgeX - placed.x;
      const awayZ: number = edgeZ - placed.z;
      const length: number = Math.hypot(awayX, awayZ);
      if (length === 0) continue;
      const spill: number = edgeNoise(index + 3, anchor, salt + 1);
      const out: number = spill * spill * rule.spread - ZONE_SCATTER.tuck;
      const x: number = edgeX + (awayX / length) * out;
      const z: number = edgeZ + (awayZ / length) * out;
      if (!floorAt(zone, x, z) || nearPlace(zone, x, z) || !clearOf(obstacles, x, z, -ZONE_SCATTER.tuck * 2)) continue;
      const prop: string | undefined = picked(rule.props, edgeNoise(anchor + 11, index, salt + 2));
      if (prop !== undefined) stones.push({ prop, x, z, yaw: edgeNoise(index, anchor + 17, salt + 3) * ZONE_SCATTER.turn, size: sized(rule.size, edgeNoise(anchor, index + 23, salt + 4)) });
    }
  });
  return stones;
}

function cliffStones(zone: ZoneDef, rule: CliffScatter, obstacles: readonly Obstacle[], salt: number): ScatterStone[] {
  return cliffSpots(zone, rule, salt).flatMap((spot: CliffSpot): ScatterStone[] => {
    const prop: string | undefined = picked(rule.props, spot.pick);
    if (prop === undefined || nearPlace(zone, spot.x, spot.z) || !clearOf(obstacles, spot.x, spot.z, 0)) return [];
    return [{ prop, x: spot.x, z: spot.z, yaw: (spot.rotationDegrees * Math.PI) / 180, size: sized(rule.size, spot.grow) }];
  });
}

export function scatterStones(content: Content, zone: ZoneDef): ScatterStone[] {
  if (zone.scatter.length === 0) return [];
  const obstacles: Obstacle[] = zoneObstacles(content, zone);
  return zone.scatter.flatMap((rule: ZoneScatter, index: number): ScatterStone[] => {
    const salt: number = (index + 1) * ZONE_SCATTER.saltStep;
    let stones: ScatterStone[];
    switch (rule.type) {
      case 'open':
        stones = openStones(zone, rule, obstacles, salt);
        break;
      case 'around':
        stones = aroundStones(content, zone, rule, obstacles, salt);
        break;
      case 'cliff':
        stones = cliffStones(zone, rule, obstacles, salt);
        break;
    }
    return stones;
  });
}
