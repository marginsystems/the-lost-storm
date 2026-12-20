import { HORIZONS, type Horizon } from '../../sim/content/horizons.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { heightAt } from '../../sim/nav/terrain.ts';
import { floorOf } from '../../sim/world/descent-path.ts';

export type { Horizon } from '../../sim/content/horizons.ts';

export function horizons(zone: ZoneDef): readonly Horizon[] {
  return floorOf(zone) === undefined ? HORIZONS.get(zone.id) ?? [] : [];
}

export function horizonHeight(zone: ZoneDef, horizon: Horizon): number {
  return heightAt(zone, zone.playerStart.x, zone.playerStart.z) + horizon.y;
}
