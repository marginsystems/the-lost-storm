import type { PlayerEventBody } from '../backend/api.ts';
import type { OverlayId } from '../hud/overlay-table.ts';

export const DOING = {
  leadMs: 1500,
} as const;

export interface Doing {
  noted(events: readonly PlayerEventBody[], now: number): void;
  opened(panels: readonly OverlayId[]): void;
  during(since: number): string;
}

export function createDoing(): Doing {
  let last: PlayerEventBody | null = null;
  let lastAt: number = -Infinity;
  let open: OverlayId | null = null;
  return {
    noted(events: readonly PlayerEventBody[], now: number): void {
      const newest: PlayerEventBody | undefined = events.at(-1);
      if (newest === undefined) return;
      last = newest;
      lastAt = now;
    },
    opened(panels: readonly OverlayId[]): void {
      open = panels.at(-1) ?? null;
    },
    during(since: number): string {
      if (last !== null && lastAt >= since - DOING.leadMs) {
        const panel: string | number | boolean | undefined = last.fields['panel'];
        return panel === undefined ? last.kind : `${last.kind} ${panel}`;
      }
      return open === null ? '' : `in ${open}`;
    },
  };
}
