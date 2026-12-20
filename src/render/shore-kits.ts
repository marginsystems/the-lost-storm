import { BOUNDARY_KITS, type BoundaryKit, type ZoneBoundary } from '../../sim/content/boundary-kits.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { floorOf } from '../../sim/world/descent-path.ts';
import { CRAZYGAMES_MODE } from '../portal-content.ts';

export type { BoundaryKit } from '../../sim/content/boundary-kits.ts';

export const SHORE_KITS: ReadonlyMap<string, BoundaryKit> = new Map<string, BoundaryKit>([...BOUNDARY_KITS.values()].map((boundary: ZoneBoundary): [string, BoundaryKit] => [boundary.id, boundary.kit]));

export function shoreKit(zone: ZoneDef): BoundaryKit | undefined {
  return zone.walls === null && zone.terrain === null ? SHORE_KITS.get(floorOf(zone)?.boundary ?? zone.id) : undefined;
}

export function weatheredBank(zone: ZoneDef): boolean {
  return (floorOf(zone)?.boundary !== undefined || BOUNDARY_KITS.get(zone.id)?.weatheredBank === true) && shoreKit(zone) !== undefined;
}

function mode(env: ImportMetaEnv | undefined): string | undefined {
  return env?.MODE;
}

export const STONE_ONLY: boolean = mode(import.meta.env) === CRAZYGAMES_MODE;
