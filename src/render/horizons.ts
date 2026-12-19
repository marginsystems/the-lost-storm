import { floorOf } from '../../sim/world/descent-path.ts';
import { heightAt } from '../../sim/nav/terrain.ts';
import type { ZoneDef } from '../../sim/content/types.ts';

export interface Horizon {
  readonly model: string;
  readonly surfaces: Readonly<Record<string, string>>;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  readonly foreground: boolean;
}

const HORIZONS: ReadonlyMap<string, readonly Horizon[]> = new Map<string, readonly Horizon[]>([
  ['the_landing', [
    { model: 'models/world/meridian_gate.glb', surfaces: { stone: 'drystone' }, x: 34.5, y: 0, z: 42.2, yaw: 0, scale: 1, foreground: true },
    { model: 'models/world/storm_crown.glb', surfaces: { stone: 'castle_wall' }, x: 32, y: -2, z: 2, yaw: 0, scale: 1, foreground: false },
    { model: 'models/world/storm_crown.glb', surfaces: { stone: 'castle_wall' }, x: 2, y: -9, z: 36, yaw: Math.PI / 2, scale: 1.15, foreground: false },
    { model: 'models/world/storm_crown.glb', surfaces: { stone: 'castle_wall' }, x: 42, y: -19, z: 62, yaw: Math.PI, scale: 1, foreground: false },
  ]],
  ['still_reach', [
    { model: 'models/world/broken_viaduct.glb', surfaces: { stone: 'black_ledge' }, x: 89, y: 0.4, z: 19.6, yaw: 0, scale: 1, foreground: false },
    { model: 'models/world/storm_crown.glb', surfaces: { stone: 'black_ledge' }, x: 86, y: -5, z: 10, yaw: 0, scale: 1.12, foreground: false },
  ]],
  ['lava_depths', [
    { model: 'models/world/caldera_forge.glb', surfaces: { stone: 'basalt', iron: 'dark_steel' }, x: 89, y: 0.8, z: 11.6, yaw: 0, scale: 1, foreground: false },
  ]],
]);

export function horizons(zone: ZoneDef): readonly Horizon[] {
  return floorOf(zone) === undefined ? HORIZONS.get(zone.id) ?? [] : [];
}

export function horizonHeight(zone: ZoneDef, horizon: Horizon): number {
  return heightAt(zone, zone.playerStart.x, zone.playerStart.z) + horizon.y;
}
