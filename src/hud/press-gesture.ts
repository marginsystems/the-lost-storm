export const PRESS_GESTURE = {
  holdMs: 480,
  slop: 10,
} as const;

export type PressPhase = 'idle' | 'pressing' | 'held' | 'moved' | 'spent';

export interface PressState {
  readonly phase: PressPhase;
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  readonly since: number;
}

export type PressInput =
  | { readonly kind: 'down'; readonly pointer: number; readonly x: number; readonly y: number; readonly at: number }
  | { readonly kind: 'move'; readonly pointer: number; readonly x: number; readonly y: number; readonly at: number }
  | { readonly kind: 'time'; readonly at: number }
  | { readonly kind: 'up'; readonly pointer: number; readonly at: number }
  | { readonly kind: 'cancel'; readonly pointer: number }
  | { readonly kind: 'click' };

export type PressOutcome = 'none' | 'tap' | 'hold' | 'drag' | 'swallow';

export interface PressStep {
  readonly state: PressState;
  readonly outcome: PressOutcome;
}

export const IDLE_PRESS: PressState = { phase: 'idle', pointer: -1, x: 0, y: 0, since: 0 };

function to(state: PressState, phase: PressPhase, outcome: PressOutcome): PressStep {
  return { state: { ...state, phase }, outcome };
}

function stay(state: PressState): PressStep {
  return { state, outcome: 'none' };
}

function due(state: PressState, at: number): boolean {
  return at - state.since >= PRESS_GESTURE.holdMs;
}

function moved(state: PressState, pointer: number, x: number, y: number, at: number): PressStep {
  if (state.phase !== 'pressing' || pointer !== state.pointer) return stay(state);
  if (due(state, at)) return to(state, 'held', 'hold');
  return Math.hypot(x - state.x, y - state.y) > PRESS_GESTURE.slop ? to(state, 'moved', 'drag') : stay(state);
}

function lifted(state: PressState, pointer: number, at: number): PressStep {
  if (pointer !== state.pointer) return stay(state);
  if (state.phase === 'pressing') return due(state, at) ? to(state, 'spent', 'hold') : to(state, 'idle', 'tap');
  if (state.phase === 'held') return to(state, 'spent', 'none');
  return state.phase === 'moved' ? to(state, 'idle', 'none') : stay(state);
}

function cancelled(state: PressState, pointer: number): PressStep {
  if (pointer !== state.pointer) return stay(state);
  if (state.phase === 'held') return to(state, 'spent', 'none');
  return state.phase === 'pressing' || state.phase === 'moved' ? to(state, 'idle', 'none') : stay(state);
}

export function stepPress(state: PressState, input: PressInput): PressStep {
  let step: PressStep;
  switch (input.kind) {
    case 'down':
      step = { state: { phase: 'pressing', pointer: input.pointer, x: input.x, y: input.y, since: input.at }, outcome: 'none' };
      break;
    case 'move':
      step = moved(state, input.pointer, input.x, input.y, input.at);
      break;
    case 'time':
      step = state.phase === 'pressing' && due(state, input.at) ? to(state, 'held', 'hold') : stay(state);
      break;
    case 'up':
      step = lifted(state, input.pointer, input.at);
      break;
    case 'cancel':
      step = cancelled(state, input.pointer);
      break;
    case 'click':
      step = state.phase === 'spent' || state.phase === 'held' ? to(state, 'idle', 'swallow') : to(state, 'idle', 'tap');
      break;
  }
  return step;
}

export function ownsMenu(state: PressState): boolean {
  return state.phase === 'pressing' || state.phase === 'held' || state.phase === 'spent';
}

export interface PressTimers {
  after(ms: number, task: () => void): () => void;
}

export interface PressHooks {
  readonly timers: PressTimers;
  readonly now: () => number;
  readonly holds: () => boolean;
  readonly building: (on: boolean) => void;
  readonly held: () => void;
}

export interface PressTracker {
  down(pointer: number, x: number, y: number): void;
  move(pointer: number, x: number, y: number): void;
  up(pointer: number): void;
  cancel(pointer: number): void;
  click(): boolean;
  forget(): void;
  ownsMenu(): boolean;
}

export function createPressTracker(hooks: PressHooks): PressTracker {
  let state: PressState = IDLE_PRESS;
  let stopTimer: (() => void) | null = null;
  const settle = (): void => {
    stopTimer?.();
    stopTimer = null;
    hooks.building(false);
  };
  let holding: boolean = false;
  const apply = (input: PressInput): PressOutcome => {
    const step: PressStep = stepPress(state, input);
    state = step.state;
    if (state.phase !== 'pressing' && stopTimer !== null) settle();
    if (step.outcome === 'hold' && holding) hooks.held();
    return step.outcome;
  };
  return {
    down(pointer: number, x: number, y: number): void {
      if (stopTimer !== null) settle();
      holding = hooks.holds();
      apply({ kind: 'down', pointer, x, y, at: hooks.now() });
      if (!holding) return;
      hooks.building(true);
      stopTimer = hooks.timers.after(PRESS_GESTURE.holdMs, (): void => {
        apply({ kind: 'time', at: hooks.now() });
      });
    },
    move(pointer: number, x: number, y: number): void {
      apply({ kind: 'move', pointer, x, y, at: hooks.now() });
    },
    up(pointer: number): void {
      apply({ kind: 'up', pointer, at: hooks.now() });
    },
    cancel(pointer: number): void {
      apply({ kind: 'cancel', pointer });
    },
    click(): boolean {
      return apply({ kind: 'click' }) === 'swallow' && holding;
    },
    forget(): void {
      if (stopTimer !== null) settle();
      state = IDLE_PRESS;
    },
    ownsMenu(): boolean {
      return holding && ownsMenu(state);
    },
  };
}
