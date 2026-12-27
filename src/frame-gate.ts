export const FRAME_GATE = {
  queuedUnderVeil: 2,
  queuedInPlay: 3,
  queuedAdaptive: 4,
  retryMs: 100,
} as const;

export interface FrameState {
  readonly playing: boolean;
  readonly blocking: boolean;
  readonly lost: boolean;
  readonly menuOpen: boolean;
  readonly hidden: boolean;
  readonly presenting: boolean;
  readonly covered: boolean;
  readonly gpuQueued: number;
}

export interface FrameGate {
  readonly collect: boolean;
  readonly queue: boolean;
  readonly step: boolean;
  readonly draw: boolean;
  readonly present: boolean;
}

export function frameGate(state: FrameState): FrameGate {
  const step: boolean = state.playing && !state.blocking && !state.lost && !state.hidden;
  const fed: boolean = !state.blocking || state.gpuQueued < FRAME_GATE.queuedUnderVeil;
  return { collect: state.playing && !state.hidden && (state.blocking || !state.lost), queue: step && !state.menuOpen, step, draw: state.playing && !state.hidden && state.presenting && fed, present: state.presenting && !state.covered };
}

export interface CoverState {
  readonly blocking: boolean;
  readonly building: boolean;
}

export function sparesFrame(gate: Pick<FrameGate, 'draw'>, cover: CoverState, gpuQueued: number): boolean {
  if (!cover.blocking) return false;
  return gate.draw || (cover.building && gpuQueued < FRAME_GATE.queuedUnderVeil);
}

export type BreakState = Pick<FrameState, 'playing' | 'blocking' | 'lost' | 'menuOpen' | 'covered'>;

export function stoppedAtBreak(state: BreakState): boolean {
  return !state.lost && (!state.playing || state.menuOpen || state.blocking || state.covered);
}

export type SceneDraw = (now: number, queued: number, firstFallback: boolean, adaptive?: boolean) => boolean;

export function createSceneDraw(): SceneDraw {
  let retryAt: number | null = null;
  return (now: number, queued: number, firstFallback: boolean, adaptive: boolean = false): boolean => {
    const limit: number = adaptive ? FRAME_GATE.queuedAdaptive : FRAME_GATE.queuedInPlay;
    if (!firstFallback && queued < limit) {
      retryAt = null;
      return true;
    }
    retryAt ??= now + FRAME_GATE.retryMs;
    if (now < retryAt) return false;
    retryAt = now + FRAME_GATE.retryMs;
    return true;
  };
}
