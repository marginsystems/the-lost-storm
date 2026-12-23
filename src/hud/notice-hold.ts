import type { OverlayState } from './overlay-core.ts';
import { OVERLAY_IDS, OVERLAY_TABLE } from './overlay-table.ts';
import type { OverlayId, OverlayLayer } from './overlay-table.ts';

const COVERING: ReadonlySet<OverlayLayer> = new Set<OverlayLayer>(['full', 'modal']);

export const NOTICE_HOLD = {
  readMs: 1400,
} as const;

export function noticesHeld(state: OverlayState): boolean {
  return OVERLAY_IDS.some((id: OverlayId): boolean => {
    if (state.phase[id] === 'closed') return false;
    const { layer } = OVERLAY_TABLE[id];
    return COVERING.has(layer) || (state.narrow && layer === 'side');
  });
}

export function readEnough(shownMs: number): boolean {
  return shownMs >= NOTICE_HOLD.readMs;
}
