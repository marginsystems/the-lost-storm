import type { OverlayState } from './overlay-core.ts';
import { OVERLAY_IDS, OVERLAY_TABLE } from './overlay-table.ts';
import type { OverlayId } from './overlay-table.ts';

const SHEETS: readonly OverlayId[] = OVERLAY_IDS.filter((id: OverlayId): boolean => OVERLAY_TABLE[id].layer === 'side' || OVERLAY_TABLE[id].layer === 'full');

export function sceneCovered(state: OverlayState): boolean {
  return state.phase.chart === 'open';
}

export function heroHidden(state: OverlayState): boolean {
  return sceneCovered(state) || (state.narrow && SHEETS.some((id: OverlayId): boolean => state.phase[id] !== 'closed'));
}
