import type { BakeLight, ZoneBakeScene } from './zone-bake-scene.ts';
import { ZONE_BAKE } from './zone-bake-scene.ts';

export const ZONE_DIRECTION = {
  nearest: 0.01,
  luma: [0.2126, 0.7152, 0.0722],
  byte: 255,
} as const;

export interface LightDirections {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

export function zoneDirectionPath(zone: string): string {
  return `${ZONE_BAKE.folder}/${zone}-direction.webp`;
}

function floorHeight(scene: ZoneBakeScene, x: number, z: number): number {
  const { columns, rows, cellSize, corners } = scene.floor;
  const column: number = Math.min(columns - 1, Math.max(0, Math.floor(x / cellSize)));
  const row: number = Math.min(rows - 1, Math.max(0, Math.floor(z / cellSize)));
  const u: number = Math.min(1, Math.max(0, x / cellSize - column));
  const v: number = Math.min(1, Math.max(0, z / cellSize - row));
  const at: number = (row * columns + column) * 4;
  const top: number = (corners[at] ?? 0) * (1 - u) + (corners[at + 1] ?? 0) * u;
  const bottom: number = (corners[at + 2] ?? 0) * (1 - u) + (corners[at + 3] ?? 0) * u;
  return top * (1 - v) + bottom * v;
}

export function lightReach(light: BakeLight, distance: number): number {
  const falloff: number = 1 / Math.max(distance ** light.decay, ZONE_DIRECTION.nearest);
  if (light.distance <= 0) return falloff;
  const edge: number = Math.min(1, Math.max(0, 1 - (distance / light.distance) ** 4));
  return falloff * edge * edge;
}

function brightness(light: BakeLight): number {
  const [r, g, b] = light.color;
  return light.intensity * (r * ZONE_DIRECTION.luma[0] + g * ZONE_DIRECTION.luma[1] + b * ZONE_DIRECTION.luma[2]);
}

function toByte(unit: number): number {
  return Math.round(Math.min(1, Math.max(0, unit)) * ZONE_DIRECTION.byte);
}

export function lightDirections(scene: ZoneBakeScene): LightDirections {
  const width: number = scene.pixelsX;
  const height: number = scene.pixelsZ;
  const rgba: Uint8Array = new Uint8Array(width * height * 4);
  const strengths: readonly number[] = scene.lights.map(brightness);
  for (let row: number = 0; row < height; row += 1) {
    const z: number = scene.z + (row + 0.5) * scene.texel;
    for (let column: number = 0; column < width; column += 1) {
      const x: number = scene.x + (column + 0.5) * scene.texel;
      const y: number = floorHeight(scene, x - scene.x, z - scene.z);
      let sumX: number = 0;
      let sumY: number = 0;
      let sumZ: number = 0;
      let total: number = 0;
      scene.lights.forEach((light: BakeLight, index: number): void => {
        const dx: number = light.x - x;
        const dy: number = light.y - y;
        const dz: number = light.z - z;
        const distance: number = Math.hypot(dx, dy, dz);
        if (distance <= 0 || (light.distance > 0 && distance >= light.distance)) return;
        const weight: number = (strengths[index] ?? 0) * lightReach(light, distance);
        sumX += (weight * dx) / distance;
        sumY += (weight * dy) / distance;
        sumZ += (weight * dz) / distance;
        total += weight;
      });
      const length: number = Math.hypot(sumX, sumY, sumZ);
      const at: number = (row * width + column) * 4;
      const aim: readonly [number, number, number] = length > 0 ? [sumX / length, sumY / length, sumZ / length] : [0, 1, 0];
      rgba[at] = toByte(aim[0] * 0.5 + 0.5);
      rgba[at + 1] = toByte(aim[1] * 0.5 + 0.5);
      rgba[at + 2] = toByte(aim[2] * 0.5 + 0.5);
      rgba[at + 3] = total > 0 ? toByte(length / total) : 0;
    }
  }
  return { width, height, rgba };
}
