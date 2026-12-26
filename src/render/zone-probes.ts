import { Color } from 'three';
import { markerKind } from '../../sim/content/markers.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { tileAtCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import type { BounceGroundGrid, BounceVolumeData } from '../three-kit/bounce-light/types.ts';
import { liftAt } from './terrain-lift.ts';
import type { BakeRgb, ZoneBakeScene } from './zone-bake-scene.ts';
import { ZONE_BAKE } from './zone-bake-scene.ts';

export const ZONE_PROBES = {
  version: 1,
  spacing: 0.75,
  heights: [0.35, 1.15, 2.1, 4.5],
  topFade: [5, 9],
  maxSide: 256,
  samples: 48,
  bounces: 4,
  bytesPerTexel: 4,
  stampBytes: 16,
  scaleBytes: 4,
} as const;

interface ProbeLight {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly color: BakeRgb;
  readonly intensity: number;
}

export interface ZoneProbeScene {
  readonly settings: typeof ZONE_PROBES;
  readonly side: number;
  readonly ground: readonly number[];
  readonly surfaces: readonly BakeRgb[];
  readonly sky: BakeRgb;
  readonly skyIntensity: number;
  readonly key: BakeRgb;
  readonly keyIntensity: number;
  readonly waypoint: ProbeLight | null;
}

export function zoneProbePath(zone: string): string {
  return `${ZONE_BAKE.folder}/${zone}-probes.bin`;
}

function probeGround(zone: ZoneDef, width: number, depth: number): BounceGroundGrid {
  const span: number = Math.ceil(Math.max(width, depth) / ZONE_PROBES.spacing);
  const side: number = span + 1;
  if (side > ZONE_PROBES.maxSide) throw new Error('Zone exceeds the single page probe limit');
  const metres: number = span * ZONE_PROBES.spacing;
  const heights: Float32Array = new Float32Array(side * side);
  for (let z: number = 0; z < side; z += 1) {
    for (let x: number = 0; x < side; x += 1) heights[z * side + x] = liftAt(zone, x * ZONE_PROBES.spacing, z * ZONE_PROBES.spacing);
  }
  return { minX: 0, minZ: 0, spanX: metres, spanZ: metres, cols: side, rows: side, heights };
}

function rgb(value: string): BakeRgb {
  const color: Color = new Color(value);
  return [color.r, color.g, color.b];
}

export function zoneProbeScene(content: Content, zone: ZoneDef, scene: ZoneBakeScene): ZoneProbeScene {
  const ground: BounceGroundGrid = probeGround(zone, scene.width, scene.depth);
  const surfaces: BakeRgb[] = [];
  for (let row: number = 0; row < scene.floor.rows; row += 1) {
    for (let column: number = 0; column < scene.floor.columns; column += 1) {
      const id: string | undefined = zone.floors[tileAtCell(zone, column, row)];
      surfaces.push(rgb(content.surfaces.get(id ?? zone.outside?.surface ?? '')?.tint ?? '#ffffff'));
    }
  }
  const at = zone.waypoint;
  const marker = at === null ? null : markerKind(content, 'waypoint', at.marker);
  return {
    settings: ZONE_PROBES, side: ground.cols, ground: Array.from(ground.heights), surfaces,
    sky: rgb(zone.ambience.skyColor), skyIntensity: zone.ambience.skyIntensity,
    key: rgb(zone.ambience.keyColor), keyIntensity: zone.ambience.keyIntensity,
    waypoint: at === null || marker === null ? null : {
      x: at.x, y: liftAt(zone, at.x, at.z) + marker.light.height, z: at.z,
      color: rgb(marker.color), intensity: marker.light.intensity * marker.levels.awake,
    },
  };
}

export function readZoneProbes(zone: ZoneDef, stamp: string, bytes: Uint8Array, lights: number): BounceVolumeData {
  const ground: BounceGroundGrid = probeGround(zone, zoneColumns(zone) * zone.cellSize, zoneRows(zone) * zone.cellSize);
  const cells: number = ground.cols - 1;
  const pixels: number = ground.cols * ground.rows * ZONE_PROBES.heights.length;
  const length: number = pixels * ZONE_PROBES.bytesPerTexel;
  const start: number = ZONE_PROBES.stampBytes + ZONE_PROBES.scaleBytes;
  if (bytes.length !== start + length * 2 || new TextDecoder().decode(bytes.subarray(0, ZONE_PROBES.stampBytes)) !== stamp) throw new Error('Mismatched probe data');
  const peak: number = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getFloat32(ZONE_PROBES.stampBytes, true);
  if (!Number.isFinite(peak) || peak <= 0) throw new Error('Invalid probe range');
  const pageData: Uint8Array = new Uint8Array([0, 0, 255, 255]);
  return {
    pageCols: 1, pageRows: 1, minPageX: 0, minPageZ: 0, atlasCols: 1, atlasRows: 1,
    innerCells: cells, dirInnerCells: cells, layerCount: ZONE_PROBES.heights.length, pageMetres: ground.spanX,
    maxIrradiance: peak, heights: ZONE_PROBES.heights, topFade: ZONE_PROBES.topFade,
    irradianceData: bytes.subarray(start, start + length), directionData: bytes.subarray(start + length), pageData, ground,
    stats: {
      pageCount: 1, textureBytes: length * 2 + pageData.byteLength + ground.heights.length * 2,
      bakeMs: 0, innerCells: cells, dirInnerCells: cells, lightCount: lights, patchCount: 0,
    },
  };
}
