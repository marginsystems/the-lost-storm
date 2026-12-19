import { VAULT_RADIUS } from '../content/regalia.ts';
import type { Place } from '../content/markers.ts';
import { zonePlaces } from '../content/markers.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import type { Blocker, NavGrid } from './grid.ts';
import { buildNavGrid, outlineBlockers, withBodies } from './grid.ts';

export function markerBodies(content: Content, zone: ZoneDef): Blocker[] {
  return zonePlaces(content, zone).flatMap((place: Place): Blocker[] => outlineBlockers(place.kind.footprints, place.x, place.z, place.yaw));
}

export function zoneGrid(content: Content, zone: ZoneDef, flags?: Readonly<Record<string, string>>): NavGrid {
  const bodies: Blocker[] = markerBodies(content, zone);
  for (const p of zone.props) {
    if (p.vault !== undefined && flags?.[p.vault.seal] !== 'yes') bodies.push({ kind: 'capsule', from: p, to: p, radius: VAULT_RADIUS });
  }
  return withBodies(buildNavGrid(zone, content.props, content.surfaces, content.player.radius), bodies);
}
