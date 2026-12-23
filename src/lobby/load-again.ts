import type { Timers } from '../backend/backend.ts';

export const LOAD_AGAIN: { readonly waitsMs: readonly number[] } = { waitsMs: [700, 2000] };

export async function loadAgain(load: () => Promise<void>, wanted: () => boolean, timers: Timers, tries: number = 0): Promise<void> {
  try {
    await load();
  } catch (error: unknown) {
    const waitMs: number | undefined = LOAD_AGAIN.waitsMs[tries];
    if (waitMs === undefined || !wanted()) throw error;
    await new Promise<void>((resolve: () => void): void => void timers.after(waitMs, resolve));
    if (!wanted()) throw error;
    await loadAgain(load, wanted, timers, tries + 1);
  }
}
