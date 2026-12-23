export interface XpPoint {
  readonly level: number;
  readonly fraction: number;
}

export type XpMove = 'still' | 'grow' | 'turn';

export function xpMove(before: XpPoint | null, now: XpPoint): XpMove {
  if (before === null) return 'grow';
  if (now.level > before.level) return 'turn';
  return now.level === before.level && now.fraction === before.fraction ? 'still' : 'grow';
}

export const XP_TURN = {
  className: 'turning',
  ms: 1800,
} as const;

export interface XpTurn {
  turn(from: number): void;
}

export interface XpTurnStage {
  start(from: number): void;
  stop(): void;
  after(ms: number, run: () => void): void;
  nextFrame(run: () => void): void;
}

export function createXpTurn(stage: XpTurnStage, shown: () => number): XpTurn {
  let playing: boolean = false;
  let again: boolean = false;
  const end = (): void => {
    stage.stop();
    playing = again;
    if (!again) return;
    again = false;
    stage.nextFrame((): void => play(shown()));
  };
  const play = (from: number): void => {
    playing = true;
    stage.start(from);
    stage.after(XP_TURN.ms, end);
  };
  return {
    turn(from: number): void {
      if (playing) again = true;
      else play(from);
    },
  };
}
