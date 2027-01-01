export const RENDER_SCALE = {
  budgetMs: 1000 / 60,
  missedAfter: 1.5,
  pacedMissedAfter: 1.3,
  presentationWindows: 3,
  paceTolerance: 1.03,
  gpuWorkShare: 0.6,
  gpuBacklog: 2,
  deepQueue: 4,
  deepShare: 0.4,
  queuedAfter: 1.1,
  ignoreOverMs: 250,
  window: 30,
  dropShare: 0.12,
  raiseShare: 0.03,
  raiseAfter: 240,
  sharpRecoveryWindows: 2,
  raiseMost: 3600,
  backoff: 2,
  undoneWithin: 180,
  settle: 15,
  floorRatio: 1,
  rescueRatio: 0.6,
  rescueOver: 1.4,
  rescueShare: 0.4,
  tightOver: 1.12,
  tightShare: 0.5,
  takeBackAfter: 1800,
  steps: [1, 0.875, 0.75, 0.6875, 0.6, 0.5, 0.4],
} as const;

export interface FrameSample {
  readonly intervalMs: number;
  readonly workMs: number;
  readonly gpuQueued: number;
}

export interface SceneRelief {
  give(): boolean;
  takeBack(): boolean;
  restore(): void;
}

const NOTHING_TO_GIVE: SceneRelief = { give: (): boolean => false, takeBack: (): boolean => false, restore: (): void => undefined };

export interface RenderScale {
  readonly scale: number;
  fit(pixelRatio: number): boolean;
  observe(sample: FrameSample): boolean;
  hold(): void;
  pace(fps: number | null): void;
}

export function scaleSteps(pixelRatio: number): readonly number[] {
  return RENDER_SCALE.steps.filter((step: number): boolean => step === 1 || pixelRatio * step >= RENDER_SCALE.rescueRatio);
}

export function sharpLevel(pixelRatio: number): number {
  return Math.max(0, scaleSteps(pixelRatio).findLastIndex((step: number): boolean => pixelRatio * step >= RENDER_SCALE.floorRatio));
}

export function rescueLevel(steps: readonly number[], level: number, meanMs: number, budgetMs: number): number {
  const wanted: number = (steps[level] ?? 1) * Math.sqrt(budgetMs / meanMs);
  const fitting: number = steps.findIndex((step: number): boolean => step <= wanted);
  return Math.max(level + 1, fitting === -1 ? steps.length - 1 : fitting);
}

export function frameBudgetMs(fps: number | null): number {
  return fps === null || !(fps > 0) ? RENDER_SCALE.budgetMs : Math.max(RENDER_SCALE.budgetMs, 1000 / fps);
}

export function createRenderScale(pixelRatio: number, fps: number | null = null, relief: SceneRelief = NOTHING_TO_GIVE): RenderScale {
  let base: number = pixelRatio;
  let budgetMs: number = frameBudgetMs(fps);
  let steps: readonly number[] = scaleSteps(base);
  let sharp: number = sharpLevel(base);
  let level: number = 0;
  let frame: number = 0;
  let settle: number = 0;
  let windowFrames: number = 0;
  let windowMisses: number = 0;
  let latePresentations: number = 0;
  let slowWindows: number = 0;
  let clearWindows: number = 0;
  let windowMs: number = 0;
  let deepFrames: number = 0;
  let deepDelays: number = 0;
  let heavyFrames: number = 0;
  let calmFrames: number = 0;
  let calmMisses: number = 0;
  let quietFrames: number = 0;
  let raiseNeed: number = RENDER_SCALE.raiseAfter;
  let raisedAt: number = Number.NEGATIVE_INFINITY;
  let raisedTo: number = -1;
  let retryHeld: boolean = false;

  const restart = (): void => {
    settle = RENDER_SCALE.settle;
    windowFrames = 0;
    windowMisses = 0;
    latePresentations = 0;
    slowWindows = 0;
    clearWindows = 0;
    windowMs = 0;
    deepFrames = 0;
    deepDelays = 0;
    heavyFrames = 0;
    calmFrames = 0;
    calmMisses = 0;
    quietFrames = 0;
  };

  return {
    get scale(): number {
      return steps[level] ?? 1;
    },
    fit(next: number): boolean {
      if (next === base) return false;
      const before: number = steps[level] ?? 1;
      base = next;
      steps = scaleSteps(base);
      sharp = sharpLevel(base);
      level = 0;
      raiseNeed = RENDER_SCALE.raiseAfter;
      raisedAt = Number.NEGATIVE_INFINITY;
      raisedTo = -1;
      retryHeld = false;
      restart();
      return before !== 1;
    },
    observe(sample: FrameSample): boolean {
      if (!(sample.intervalMs > 0) || sample.intervalMs > RENDER_SCALE.ignoreOverMs) return false;
      frame += 1;
      if (settle > 0) {
        settle -= 1;
        return false;
      }
      const paced: boolean = budgetMs > RENDER_SCALE.budgetMs;
      const missed: boolean = sample.intervalMs > budgetMs * (paced ? RENDER_SCALE.pacedMissedAfter : RENDER_SCALE.missedAfter);
      const onGpu: boolean = missed && sample.gpuQueued > 0 && (sample.workMs < budgetMs * RENDER_SCALE.gpuWorkShare || sample.gpuQueued >= RENDER_SCALE.gpuBacklog);
      windowFrames += 1;
      windowMs += sample.intervalMs;
      const deep: boolean = sample.gpuQueued >= RENDER_SCALE.deepQueue;
      const delayed: boolean = deep && sample.intervalMs > budgetMs * RENDER_SCALE.queuedAfter;
      if (onGpu) windowMisses += 1;
      else if (missed && paced && sample.workMs < sample.intervalMs * RENDER_SCALE.gpuWorkShare) latePresentations += 1;
      if (deep) deepFrames += 1;
      if (delayed) deepDelays += 1;
      if (sample.gpuQueued > 0 || sample.workMs >= budgetMs * RENDER_SCALE.gpuWorkShare) heavyFrames += 1;
      calmFrames += 1;
      if (delayed || (level > sharp ? onGpu : missed)) calmMisses += 1;
      if (windowFrames >= RENDER_SCALE.window) {
        const congested: boolean = deepFrames / windowFrames >= RENDER_SCALE.deepShare && deepDelays / windowFrames >= RENDER_SCALE.dropShare;
        const meanMs: number = windowMs / windowFrames;
        const frequent: boolean = (windowMisses + latePresentations) / windowFrames >= RENDER_SCALE.rescueShare;
        const gpuLimited: boolean = windowMisses / windowFrames >= RENDER_SCALE.dropShare || congested;
        const struggling: boolean = frequent && gpuLimited && meanMs > budgetMs * RENDER_SCALE.rescueOver;
        const lowest: number = struggling ? steps.length - 1 : sharp;
        const clear: boolean = windowMisses === 0 && deepFrames === 0 && meanMs <= budgetMs * RENDER_SCALE.pacedMissedAfter;
        clearWindows = level > sharp && clear ? clearWindows + 1 : 0;
        if (clearWindows >= RENDER_SCALE.sharpRecoveryWindows && level === raisedTo && frame - raisedAt > RENDER_SCALE.undoneWithin) {
          retryHeld = true;
        }
        const onPace: boolean = paced && meanMs <= budgetMs * RENDER_SCALE.paceTolerance;
        if (onPace && level <= sharp && clear) calmMisses -= latePresentations;
        slowWindows = frequent && !gpuLimited && !onPace ? slowWindows + 1 : 0;
        const short: boolean = slowWindows >= RENDER_SCALE.presentationWindows || gpuLimited;
        const tight: boolean = meanMs > budgetMs * RENDER_SCALE.tightOver && heavyFrames / windowFrames >= RENDER_SCALE.tightShare;
        const dropping: boolean = short && level < lowest;
        deepFrames = 0;
        deepDelays = 0;
        heavyFrames = 0;
        windowFrames = 0;
        windowMisses = 0;
        latePresentations = 0;
        windowMs = 0;
        if ((short || tight) && relief.give()) {
          restart();
          return false;
        }
        if (dropping) {
          retryHeld = false;
          const undone: boolean = frame - raisedAt <= RENDER_SCALE.undoneWithin;
          if (undone) raiseNeed = Math.min(RENDER_SCALE.raiseMost, raiseNeed * RENDER_SCALE.backoff);
          level = struggling && !undone ? rescueLevel(steps, level, meanMs, budgetMs) : level + 1;
          restart();
          return true;
        }
      }
      const recovering: boolean = clearWindows >= RENDER_SCALE.sharpRecoveryWindows && (raiseNeed === RENDER_SCALE.raiseAfter || retryHeld);
      if (recovering || calmFrames >= raiseNeed) {
        const calm: boolean = calmMisses / calmFrames <= RENDER_SCALE.raiseShare;
        const raising: boolean = recovering || (calm && level > 0);
        quietFrames = calm ? quietFrames + calmFrames : 0;
        calmFrames = 0;
        calmMisses = 0;
        if (raising) {
          level -= 1;
          raisedAt = frame;
          raisedTo = level;
          restart();
          return true;
        }
        if (quietFrames >= RENDER_SCALE.takeBackAfter && relief.takeBack()) restart();
      }
      return false;
    },
    hold(): void {
      relief.restore();
    },
    pace(next: number | null): void {
      const wanted: number = frameBudgetMs(next);
      if (wanted === budgetMs) return;
      budgetMs = wanted;
      restart();
    },
  };
}
