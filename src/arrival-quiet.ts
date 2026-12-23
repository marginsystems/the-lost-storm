export const ARRIVAL_QUIET = {
  afterMs: 2000,
} as const;

export function quietAfter(moving: () => boolean, afterMs: number, now: () => number): () => boolean {
  let lastMoved: number = Number.NEGATIVE_INFINITY;
  return (): boolean => {
    if (moving()) lastMoved = now();
    return now() - lastMoved < afterMs;
  };
}
