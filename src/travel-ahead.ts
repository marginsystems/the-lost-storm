import type { Content, ZoneDef } from '../sim/content/types.ts';
import { prepareZoneWork } from '../sim/world/zones.ts';
import type { FramePacer, LatestPaced } from './render/paced-work.ts';
import { browserPacer, latestPaced } from './render/paced-work.ts';

export const TRAVEL_AHEAD = { frameMs: 8 } as const;

export function travelAhead(content: Content, pacer: FramePacer = browserPacer()): (zone: ZoneDef) => void {
  const paced: LatestPaced = latestPaced(pacer, TRAVEL_AHEAD.frameMs);
  return (zone: ZoneDef): void => void paced(prepareZoneWork(content, zone));
}
