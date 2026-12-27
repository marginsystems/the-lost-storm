import type { Vector3 } from 'three';
import { Color } from 'three';
import type { Content, PropDef, PropLight, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import { lightPoint } from './prop-lights.ts';
import { fixtureLights } from './street-fixtures.ts';
import { liftAt, tileLift } from './terrain-lift.ts';
import type { StaticPlacement } from './zone-placements.ts';
import { appearance, staticPlacements } from './zone-placements.ts';
import type { ZoneProbeScene } from './zone-probes.ts';

export const ZONE_BAKE = {
  version: 1,
  texel: 0.5,
  poolKnee: 12,
  rounding: 1000,
  folder: 'textures/light-bakes',
} as const;

export type BakeRgb = readonly [number, number, number];

export interface BakePlacement {
  readonly prop: string;
  readonly model: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  readonly lit: boolean;
}

export interface BakeLight {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly color: BakeRgb;
  readonly intensity: number;
  readonly distance: number;
  readonly decay: number;
}

export interface BakeFloor {
  readonly columns: number;
  readonly rows: number;
  readonly cellSize: number;
  readonly corners: readonly number[];
}

export interface ZoneBakeScene {
  readonly zone: string;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly texel: number;
  readonly pixelsX: number;
  readonly pixelsZ: number;
  readonly placements: readonly BakePlacement[];
  readonly lights: readonly BakeLight[];
  readonly floor: BakeFloor;
}

interface Placed {
  readonly def: PropDef;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly size: number;
}

const DEGREES: number = Math.PI / 180;

function rounded(value: number): number {
  return Math.round(value * ZONE_BAKE.rounding) / ZONE_BAKE.rounding;
}

function linear(hex: string): BakeRgb {
  const color: Color = new Color(hex);
  return [rounded(color.r), rounded(color.g), rounded(color.b)];
}

export function zoneBakePath(zone: string): string {
  return `${ZONE_BAKE.folder}/${zone}.webp`;
}

export function bakesZone(zone: ZoneDef): boolean {
  return zone.kind !== 'void' && zone.tiles.length > 0;
}

function placedProps(content: Content, zone: ZoneDef): Placed[] {
  const placed: Placed[] = [];
  for (const piece of staticPlacements(content, zone, QUALITY_TIERS.desktop.barrierRows) satisfies StaticPlacement[]) {
    const def: PropDef | undefined = content.props.get(piece.prop);
    if (def !== undefined) placed.push({ def, x: piece.x, y: 0, z: piece.z, yaw: piece.yaw, size: piece.size });
  }
  for (const prop of zone.props satisfies readonly ZoneProp[]) {
    const def: PropDef | undefined = content.props.get(prop.prop);
    if (def === undefined || prop.when.length > 0 || def.cache !== null) continue;
    placed.push({ def, x: prop.x, y: prop.y, z: prop.z, yaw: prop.rotationDegrees * DEGREES, size: 1 });
  }
  return placed;
}

function bakeLight(light: PropLight, x: number, y: number, z: number, yaw: number): BakeLight {
  const point: Vector3 = lightPoint(light, x, y, z, yaw);
  return { x: rounded(point.x), y: rounded(point.y), z: rounded(point.z), color: linear(light.color), intensity: light.intensity, distance: light.distance, decay: light.decay };
}

function floorCorners(zone: ZoneDef, columns: number, rows: number): number[] {
  const size: number = zone.cellSize;
  const corners: number[] = [];
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      const left: number = column * size;
      const top: number = row * size;
      corners.push(
        rounded(tileLift(zone, column, row, left, top)),
        rounded(tileLift(zone, column, row, left + size, top)),
        rounded(tileLift(zone, column, row, left, top + size)),
        rounded(tileLift(zone, column, row, left + size, top + size)),
      );
    }
  }
  return corners;
}

export function zoneBakeScene(content: Content, zone: ZoneDef): ZoneBakeScene {
  const columns: number = Math.max(zoneColumns(zone), ...zone.tiles.map((line: string): number => line.length));
  const rows: number = zoneRows(zone);
  const width: number = columns * zone.cellSize;
  const depth: number = rows * zone.cellSize;
  const placements: BakePlacement[] = [];
  const lights: BakeLight[] = [];
  for (const each of placedProps(content, zone)) {
    const y: number = each.y + liftAt(zone, each.x, each.z);
    const look = appearance(each.def.model, each.def.scale * each.size, each.x, each.z);
    placements.push({ prop: each.def.id, model: look.model, x: rounded(each.x), y: rounded(y), z: rounded(each.z), yaw: rounded(each.yaw), scale: rounded(look.scale), lit: each.def.light !== null });
    if (each.def.light !== null) lights.push(bakeLight(each.def.light, each.x, y, each.z, each.yaw));
    for (const lamp of fixtureLights({ model: look.model, x: each.x, y, z: each.z, yaw: each.yaw, scale: look.scale })) {
      lights.push({ ...lamp, x: rounded(lamp.x), y: rounded(lamp.y), z: rounded(lamp.z) });
    }
  }
  return {
    zone: zone.id,
    x: 0,
    z: 0,
    width,
    depth,
    texel: ZONE_BAKE.texel,
    pixelsX: Math.ceil(width / ZONE_BAKE.texel),
    pixelsZ: Math.ceil(depth / ZONE_BAKE.texel),
    placements,
    lights,
    floor: { columns, rows, cellSize: zone.cellSize, corners: floorCorners(zone, columns, rows) },
  };
}

function fnv(text: string, seed: number): number {
  let hash: number = seed >>> 0;
  for (let index: number = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function bakeFingerprint(scene: ZoneBakeScene, probes?: ZoneProbeScene): string {
  const text: string = JSON.stringify({ version: ZONE_BAKE.version, knee: ZONE_BAKE.poolKnee, barrierRows: QUALITY_TIERS.desktop.barrierRows, scene, probes });
  return [fnv(text, 0x811c9dc5), fnv(text, 0x050c5d1f)].map((part: number): string => part.toString(16).padStart(8, '0')).join('');
}
