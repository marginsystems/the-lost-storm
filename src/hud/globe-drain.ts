export const DRAIN = {
  seconds: 1.2,
  sloshShare: 0.04,
  sloshBase: 2.5,
  sloshGain: 24,
  sloshMost: 8,
} as const;

export interface DrainState {
  readonly fill: number;
  readonly drainTo: number;
  readonly left: number;
}

export const FULL_DRAIN: DrainState = { fill: -1, drainTo: -1, left: 0 };

export function stepDrain(state: DrainState, fill: number, dt: number): DrainState {
  if (state.fill >= 0 && fill < state.fill) return { fill, drainTo: fill, left: DRAIN.seconds };
  const left: number = Math.max(0, state.left - dt);
  return { fill, drainTo: left > 0 ? state.drainTo : fill, left };
}

export function sloshDegrees(before: number, after: number): number {
  const share: number = before < 0 ? 0 : Math.abs(after - before);
  return share < DRAIN.sloshShare ? 0 : Math.min(DRAIN.sloshMost, DRAIN.sloshBase + share * DRAIN.sloshGain);
}
