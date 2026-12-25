import type { ZoneExit } from '../content/types.ts';
import type { ReadonlyVec2 } from '../math.ts';
import { t } from '../text/translate.ts';

export const STAIR_EXIT = { id: 'long_stair', radius: 2, marker: 'way_down', step: 3 } as const;

export function isStair(exit: Pick<ZoneExit, 'id'>): boolean {
  return exit.id === STAIR_EXIT.id;
}

export function stairAt(at: ReadonlyVec2): ZoneExit {
  return {
    id: STAIR_EXIT.id, x: at.x, z: at.z, radius: STAIR_EXIT.radius, to: '', toExit: '', arrival: { x: at.x, z: at.z + STAIR_EXIT.step }, requires: [],
    lockedHint: t('Beat the Warden before the clock runs out to open the Long Stair.'), hiddenWhenLocked: false, look: 'ring', marker: STAIR_EXIT.marker, label: t('The Long Stair'),
  };
}
