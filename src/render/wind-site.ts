import forges from '../../data/forge-yards.json' with { type: 'json' };
import { MILL_SURFACES } from './mill-site.ts';
import rims from '../../data/wind-rims.json' with { type: 'json' };
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { isFloorCell, wallEdges } from '../../sim/nav/layout.ts';
import { lineWalkable, type NavGrid } from '../../sim/nav/grid.ts';
import { zoneGrid } from '../../sim/nav/marker-bodies.ts';
import { heightAt } from '../../sim/nav/terrain.ts';

export const WIND_MODELS = ['tower', 'vanes', 'drive', 'pin', 'cam', 'hammer'].map((name: string): string => 'models/boundaries/gale_' + name + '.glb');
export const WIND_SURFACES = { ...MILL_SURFACES, sail: 'camp_canvas', stripe: 'camp_canvas' };

export const FORGE_MODELS = ['works', 'drive', 'pin', 'sector', 'ram'].map((name: string): string => 'models/boundaries/kiln_' + name + '.glb');
export const FORGE_SURFACES = { ...MILL_SURFACES, stone: 'scorched_stone' };

const BANK = { cell: 2, margin: 11, approach: 4, half: 3, slope: 0.4, back: 5 } as const;

export function windClear(site: ReadonlyVec2, grid: NavGrid): boolean {
  const { x, z } = site;
  return lineWalkable(grid, { x: x - BANK.half, z: z + BANK.approach }, { x: x + BANK.half, z: z + BANK.approach }) && lineWalkable(grid, { x, z: z + 1 }, { x, z: z + BANK.approach });
}

export function windListed(zone: ZoneDef): boolean {
  return rims.includes(zone.id);
}

export function forgeListed(zone: ZoneDef): boolean {
  return forges.includes(zone.id);
}

export function windSite(content: Content, zone: ZoneDef): ReadonlyVec2 | undefined {
  return windListed(zone) ? ridgeSite(content, zone) : undefined;
}

export function forgeSite(content: Content, zone: ZoneDef): ReadonlyVec2 | undefined {
  return forgeListed(zone) ? ridgeSite(content, zone) : undefined;
}

function ridgeSite(content: Content, zone: ZoneDef): ReadonlyVec2 | undefined {
  if (!zone.terrain || zone.cellSize !== BANK.cell) return undefined;
  const grid = zoneGrid(content, zone);
  const markers: ReadonlyVec2[] = [...zone.exits, ...zone.checkpoints, zone.playerStart];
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
    const level = heightAt(zone, x, z);
    if (![-3, -2, -1, 0, 1, 2].every((i): boolean => !floor(i, -1) && !floor(i, -2) && !floor(i, -3) && Math.abs(heightAt(zone, x + i * BANK.cell, z - BANK.half) - level) < BANK.slope))
      continue;
    if (zone.props.some((p): boolean => Math.abs(x - p.x) < BANK.half && p.z >= z - BANK.back && p.z < z + BANK.approach)) continue;
    if (!windClear(edge, grid)) continue;
    best = { x, z };
    score = distance(zone.playerStart);
  }
  return best;
}
