import { swingRoom } from './gate-swing.ts';
import { floorOf } from '../../sim/world/descent-path.ts';
import { ROAD_GATES, type GateStyle } from '../../sim/content/road-gates.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { floorCells, isFloorCell } from '../../sim/nav/layout.ts';
import { lineWalkable, type NavGrid } from '../../sim/nav/grid.ts';
import { zoneGrid } from '../../sim/nav/marker-bodies.ts';

export type { GateStyle } from '../../sim/content/road-gates.ts';

export function gateModels(style: GateStyle): readonly string[] {
  const base: string = 'models/boundaries/drive_';
  const variant: string = style === 'sun' ? base : base + style + '_';
  return [variant + 'leaf.glb', base + 'pier.glb', base + 'crown.glb', base + 'pinion.glb', variant + (style === 'sun' ? 'arbor' : 'ring') + '.glb', variant + (style === 'sun' ? 'ratchet' : 'motor') + '.glb'];
}

const CROSSING = {
  minSpan: 9, maxSpan: 12, start: 14, exit: 13, arrival: 11, marker: 10,
  propDepth: 1.45, pierMargin: 1.2, vaultMargin: 7, inset: 1,
  approach: 7, flank: 3, bankWeight: 5, distanceWeight: 0.01,
} as const;

export interface GateSite extends ReadonlyVec2 {
  readonly style: GateStyle;
  readonly width: number;
  readonly acrossX: boolean;
}

export function gatePoint(site: GateSite, along: number, across: number): ReadonlyVec2 {
  return { x: site.x + (site.acrossX ? across : along), z: site.z + (site.acrossX ? along : across) };
}

function clear(site: GateSite, zone: ZoneDef, grid: NavGrid): boolean {
  const distance = (point: ReadonlyVec2): number => Math.hypot(site.x - point.x, site.z - point.z);
  if (distance(zone.playerStart) < CROSSING.start || zone.exits.some((exit): boolean => distance(exit) < CROSSING.exit || distance(exit.arrival) < CROSSING.arrival)) return false;
  if (zone.checkpoints.some((point): boolean => distance(point) < CROSSING.marker) || (zone.waypoint && distance(zone.waypoint) < CROSSING.marker) || (zone.portalSpot && distance(zone.portalSpot) < CROSSING.marker)) return false;
  if (zone.props.some((prop): boolean => prop.vault === undefined ? Math.abs(site.acrossX ? prop.z - site.z : prop.x - site.x) < CROSSING.propDepth && distance(prop) < site.width / 2 + CROSSING.pierMargin : distance(prop) < site.width / 2 + CROSSING.vaultMargin)) return false;
  for (const across of [0, CROSSING.inset - site.width / 2, site.width / 2 - CROSSING.inset]) {
    const depth: number = across === 0 ? CROSSING.approach : CROSSING.flank;
    if (!lineWalkable(grid, gatePoint(site, -depth, across), gatePoint(site, depth, across))) return false;
  }
  return lineWalkable(grid, gatePoint(site, 0, CROSSING.inset - site.width / 2), gatePoint(site, 0, site.width / 2 - CROSSING.inset));
}

export function gateSite(content: Content, zone: ZoneDef): GateSite | undefined {
  const style: GateStyle | undefined = ROAD_GATES.get(zone.id);
  if (style === undefined || floorOf(zone) !== undefined || zone.terrain || zone.walls || !zone.outside || zone.outside.barrier) return undefined;
  const grid: NavGrid = zoneGrid(content, zone);
  const s: number = zone.cellSize;
  let best: GateSite | undefined;
  let score: number = -Infinity;
  for (const { column, row } of floorCells(zone)) {
    for (const [u, v] of [[1, 0], [0, 1]] as const) {
      const floor = (i: number, offset: number): boolean => isFloorCell(zone, column + i * u + v * offset, row + i * v + u * offset);
      if (floor(-1, 0)) continue;
      let n: number = 1;
      while (n * s <= CROSSING.maxSpan && floor(n, 0)) n++;
      if (n * s < CROSSING.minSpan || n * s > CROSSING.maxSpan) continue;
      const site: GateSite = { x: (column + 0.5 + u * (n - 1) / 2) * s, z: (row + 0.5 + v * (n - 1) / 2) * s, width: n * s, acrossX: u === 1, style };
      if (!clear(site, zone, grid) || !swingRoom(site, zone, grid)) continue;
      const banks: number = [-1, 1].reduce((sum: number, side: number): number => sum + Number(!floor(-1, side)) + Number(!floor(n, side)), 0);
      const rank: number = banks * CROSSING.bankWeight - site.width - Math.hypot(site.x - zone.playerStart.x, site.z - zone.playerStart.z) * CROSSING.distanceWeight;
      if (rank > score) {
        score = rank;
        best = site;
      }
    }
  }
  return best;
}
