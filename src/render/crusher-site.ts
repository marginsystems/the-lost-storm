import yards from '../../data/crusher-yards.json' with { type: 'json' };
import { gateSite } from './gate-sites.ts';
import { windClear } from './wind-site.ts';
import { MILL_SURFACES } from './mill-site.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { isFloorCell, wallEdges } from '../../sim/nav/layout.ts';
import { zoneGrid } from '../../sim/nav/marker-bodies.ts';
export const CRUSHER_MODELS = ['works', 'gear', 'motor', 'drum', 'ore'].map((name: string): string => 'models/boundaries/sift_' + name + '.glb');
export const CRUSHER_SURFACES = { ...MILL_SURFACES, stone: 'basalt' };
const BANK = { cell: 2, margin: 12, half: 4.8, back: 6, approach: 4 } as const;

export function crusherListed(zone: ZoneDef): boolean {
  return yards.includes(zone.id);
}

export function crusherSite(content: Content, zone: ZoneDef): ReadonlyVec2 | undefined {
  if (!crusherListed(zone) || zone.terrain || zone.cellSize !== BANK.cell) return undefined;
  const gate = gateSite(content, zone);
  const grid = zoneGrid(content, zone);
  const markers: ReadonlyVec2[] = [...zone.exits, ...zone.checkpoints, zone.playerStart];
  if (gate) markers.push(gate);
  if (zone.waypoint) markers.push(zone.waypoint);
  if (zone.portalSpot) markers.push(zone.portalSpot);
  let best: ReadonlyVec2 | undefined;
  let score = Infinity;
  for (const edge of wallEdges(zone)) {
    if (edge.side !== 'north' || edge.z < BANK.back) continue;
    const { x, z, column, row } = edge;
    const distance = (p: ReadonlyVec2): number => Math.hypot(x - p.x, z - p.z);
    if (distance(zone.playerStart) >= score || markers.some((p): boolean => distance(p) < BANK.margin)) continue;
    const floor = (i: number, j: number): boolean => isFloorCell(zone, column + i, row + j);

    if (![-2, -1, 0, 1, 2].every((i): boolean => !floor(i, -1) && !floor(i, -2) && !floor(i, -3)) || ![-1, 0, 1].every((i): boolean => floor(i, 0) && floor(i, 1))) continue;
    if (zone.props.some((p): boolean => Math.abs(x - p.x) < BANK.half && p.z >= z - BANK.back && p.z < z + BANK.approach)) continue;
    if (!windClear(edge, grid)) continue;
    best = { x, z };
    score = distance(zone.playerStart);
  }
  return best;
}
