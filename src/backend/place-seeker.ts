import type { Clock } from './backend.ts';

export const PLACE_SEEKER: { readonly missingStatus: number; readonly requestMs: number; readonly firstWaitMs: number; readonly mostWaitMs: number } = {
  missingStatus: 404,
  requestMs: 8000,
  firstWaitMs: 60_000,
  mostWaitMs: 600_000,
};

export interface PlaceSeekerParts {
  readonly seat: (signal: AbortSignal) => Promise<string | null>;
  readonly clock: Clock;
  readonly held: () => string | null;
  readonly found: (token: string) => void;
}

export interface PlaceSeeker {
  refused(status: number): void;
}

export function placeWaitMs(misses: number): number {
  return Math.min(PLACE_SEEKER.mostWaitMs, PLACE_SEEKER.firstWaitMs * 2 ** Math.max(0, misses - 1));
}

export function createPlaceSeeker(parts: PlaceSeekerParts): PlaceSeeker {
  let seeking: boolean = false;
  let misses: number = 0;
  let nextAt: number = Number.NEGATIVE_INFINITY;
  const seated = async (): Promise<string | null> => {
    try {
      return await parts.seat(AbortSignal.timeout(PLACE_SEEKER.requestMs));
    } catch {
      return null;
    }
  };
  const seek = async (before: string): Promise<void> => {
    seeking = true;
    const token: string | null = await seated();
    seeking = false;
    if (token === null || token === before) {
      misses += 1;
      nextAt = parts.clock() + placeWaitMs(misses);
      return;
    }
    misses = 0;
    if (parts.held() === before) parts.found(token);
  };
  return {
    refused(status: number): void {
      const held: string | null = parts.held();
      if (status === PLACE_SEEKER.missingStatus && held !== null && !seeking && parts.clock() >= nextAt) void seek(held);
    },
  };
}
