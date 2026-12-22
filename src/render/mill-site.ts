import yards from '../../data/mill-yards.json' with { type: 'json' };
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { isFloorCell, wallEdges } from '../../sim/nav/layout.ts';
import { lineWalkable, type NavGrid } from '../../sim/nav/grid.ts';
import { zoneGrid } from '../../sim/nav/marker-bodies.ts';

export const MILL_MODELS = ['mill_frame', 'mill_wheel', 'mill_drive', 'mill_pinion', 'mill_rod', 'mill_ram'].map((name: string): string => 'models/boundaries/' + name + '.glb');
export const MILL_SURFACES = { stone: 'lichen_stone', base: 'basalt', iron: 'rusted_iron', brass: 'clean_bronze', wood: 'wet_planks', oak: 'planks', steel: 'worn_steel' };
export const MILL = { cell: 3, width: 9, back: 6, stand: 2, flank: 3.6, marker: 9, clearance: 0.4 } as const;

export interface MillSite extends ReadonlyVec2 {
  readonly west: boolean;
}

export function millPoint(site: MillSite, across: number, depth: number): ReadonlyVec2 {
  return { x: site.x + (site.west ? depth : across), z: site.z + (site.west ? -across : depth) };
}

export function millClear(site: MillSite, grid: NavGrid): boolean {
  return lineWalkable(grid, millPoint(site, -MILL.flank, MILL.stand), millPoint(site, MILL.flank, MILL.stand)) && lineWalkable(grid, millPoint(site, 0, 1), millPoint(site, 0, 5));
}

export function millListed(zone: ZoneDef): boolean {
  return yards.includes(zone.id);
}

export function millSite(content: Content, zone: ZoneDef): MillSite | undefined {
  if (!millListed(zone) || zone.cellSize !== MILL.cell || !zone.outside || zone.outside.barrier || zone.terrain || zone.walls) return undefined;
  const grid: NavGrid = zoneGrid(content, zone);
  let best: MillSite | undefined;
  let score: number = Infinity;
  const markers: ReadonlyVec2[] = [...zone.exits, ...zone.checkpoints, zone.playerStart];
  if (zone.waypoint) markers.push(zone.waypoint);
  if (zone.portalSpot) markers.push(zone.portalSpot);
  for (const edge of wallEdges(zone)) {
    if (edge.side !== 'north' && edge.side !== 'west') continue;
    if (edge.side === 'north' ? edge.row < 2 : edge.column < 2) continue;
    const site: MillSite = { x: edge.x, z: edge.z, west: edge.side === 'west' };
    const distance = (p: ReadonlyVec2): number => Math.hypot(p.x - site.x, p.z - site.z);
    if (markers.some((p: ReadonlyVec2): boolean => distance(p) < MILL.marker)) continue;
    const floor = (i: number, j: number): boolean => isFloorCell(zone, edge.column + (site.west ? j : i), edge.row + (site.west ? -i : j));
    if (![-1, 0, 1].every((i: number): boolean => floor(i, 0) && floor(i, 1) && !floor(i, -1) && !floor(i, -2))) continue;
    if (zone.props.some((p): boolean => {
      const across: number = site.west ? site.z - p.z : p.x - site.x;
      const depth: number = site.west ? p.x - site.x : p.z - site.z;
      return Math.abs(across) < MILL.width / 2 + MILL.clearance && depth > -MILL.back && depth < MILL.stand + MILL.clearance;
    }) || !millClear(site, grid)) continue;
    const rank: number = distance(zone.playerStart) + (site.west ? MILL.width : 0);
    if (rank < score) {
      score = rank;
      best = site;
    }
  }
  return best;
}
