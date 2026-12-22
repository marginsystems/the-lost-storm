import type { ReadonlyVec2 } from '../math.ts';
import { distance } from '../math.ts';
import { blockerGap, propBlockers } from '../nav/grid.ts';
import type { Blocker } from '../nav/grid.ts';
import { heightAt, standsAt, terrainCell } from '../nav/terrain.ts';
import type { TerrainCell } from '../nav/terrain.ts';
import { tileAtCell } from '../nav/layout.ts';
import type { Content, NpcDef, PropDef, SurfaceDef, ZoneDef, ZoneNpc, ZoneProp } from './types.ts';

export const KEEPER = {
  reaches: [2.8, 3.2, 3.7],
  frontDegrees: 45,
  turns: [-68, 68, -48, 90, -90, -112, 112, 45, -22, 135, -135, 22, 157, -157, 180, 0],
  glanceDegrees: 38,
  room: 0.75,
  bodyGap: 0.65,
  vesselGap: 1.6,
  placeGap: 3,
  level: 0.25,
  nearby: 9,
} as const;

const DEGREES: number = Math.PI / 180;

function openGround(content: Content, zone: ZoneDef, at: ReadonlyVec2): boolean {
  if (!standsAt(zone, at.x, at.z, KEEPER.room)) return false;
  const cell: TerrainCell = terrainCell(zone, at.x, at.z);
  const surface: SurfaceDef | undefined = content.surfaces.get(zone.floors[tileAtCell(zone, cell.column, cell.row)] ?? '');
  return surface !== undefined && !surface.blocks && surface.heat === null;
}

function clearOfProp(content: Content, prop: ZoneProp, at: ReadonlyVec2): boolean {
  const def: PropDef | undefined = content.props.get(prop.prop);
  if (def === undefined) return true;
  if ((def.cache !== null || prop.when.length > 0) && distance(prop, at) < KEEPER.vesselGap) return false;
  return propBlockers(def, prop.x, prop.z, prop.rotationDegrees).every((blocker: Blocker): boolean => blockerGap(blocker, at.x, at.z) >= KEEPER.bodyGap);
}

function clearOfPlaces(zone: ZoneDef, at: ReadonlyVec2): boolean {
  const places: readonly ReadonlyVec2[] = [...zone.exits, ...zone.checkpoints, ...zone.npcs, ...(zone.waypoint === null ? [] : [zone.waypoint])];
  return places.every((place: ReadonlyVec2): boolean => distance(place, at) >= KEEPER.placeGap);
}

export function keeperPlace(content: Content, zone: ZoneDef, vault: ZoneProp, npc: string): ZoneNpc | null {
  const near: readonly ZoneProp[] = zone.props.filter((prop: ZoneProp): boolean => prop !== vault && distance(prop, vault) <= KEEPER.nearby);
  const floor: number = heightAt(zone, vault.x, vault.z);
  for (const reach of KEEPER.reaches) {
    for (const turn of KEEPER.turns) {
      const angle: number = (KEEPER.frontDegrees + turn) * DEGREES;
      const at: ReadonlyVec2 = { x: vault.x + Math.sin(angle) * reach, z: vault.z + Math.cos(angle) * reach };
      if (!openGround(content, zone, at) || Math.abs(heightAt(zone, at.x, at.z) - floor) > KEEPER.level) continue;
      if (!clearOfPlaces(zone, at) || !near.every((prop: ZoneProp): boolean => clearOfProp(content, prop, at))) continue;
      return { npc, x: at.x, z: at.z, facingDegrees: KEEPER.frontDegrees - Math.sign(turn) * KEEPER.glanceDegrees, when: [], leave: 0, ward: false };
    }
  }
  return null;
}

function withKeeper(content: Content, zone: ZoneDef, npc: string): ZoneDef {
  const vault: ZoneProp | undefined = zone.props.find((prop: ZoneProp): boolean => prop.vault !== undefined);
  if (vault === undefined || zone.npcs.some((placed: ZoneNpc): boolean => placed.npc === npc)) return zone;
  const keeper: ZoneNpc | null = keeperPlace(content, zone, vault, npc);
  return keeper === null ? zone : { ...zone, npcs: [...zone.npcs, keeper] };
}

export function withVaultKeepers(content: Content): Content {
  const keeper: NpcDef | undefined = [...content.npcs.values()].find((npc: NpcDef): boolean => npc.tends === 'vault');
  if (keeper === undefined) return content;
  return { ...content, zones: new Map<string, ZoneDef>([...content.zones].map(([id, zone]: [string, ZoneDef]): [string, ZoneDef] => [id, withKeeper(content, zone, keeper.id)])) };
}
