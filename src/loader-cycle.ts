export const LOADER_CYCLE = {
  showDelayMs: 250,
  cycleMs: 720,
} as const;

export interface LoaderTiming {
  readonly showDelayMs: number;
  readonly cycleMs: number;
}

export function loaderExitAt(doneAtMs: number, timing: LoaderTiming = LOADER_CYCLE): number {
  if (doneAtMs < timing.showDelayMs) return doneAtMs;
  const cycles: number = Math.max(1, Math.ceil((doneAtMs - timing.showDelayMs) / timing.cycleMs));
  return timing.showDelayMs + cycles * timing.cycleMs;
}

export function loaderCycles(exitAtMs: number, timing: LoaderTiming = LOADER_CYCLE): number {
  return Math.max(0, Math.round((exitAtMs - timing.showDelayMs) / timing.cycleMs));
}
