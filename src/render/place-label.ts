import type { PlaceRef } from '../../sim/content/markers.ts';

export const PLACE_LABEL = {
  waypointId: 'waypoint',
  portalId: 'way:home',
} as const;

export function placeLabelId(place: PlaceRef | null): string | null {
  if (place === null || place.type === 'checkpoint') return null;
  if (place.type === 'exit') return place.exit;
  return place.type === 'portal' ? PLACE_LABEL.portalId : PLACE_LABEL.waypointId;
}
