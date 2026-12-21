export const COMMAND_PACE = {
  repeatMs: 50,
  crowdedMs: 150,
  windowMs: 1000,
  busyPresses: 6,
} as const;

export type RepeatStream = 'steer' | 'walk';

export interface CommandPace {
  due(stream: RepeatStream, at: number): boolean;
  sent(stream: RepeatStream | null, at: number): void;
  restart(): void;
}

export function createCommandPace(): CommandPace {
  let presses: number[] = [];
  let steerAt: number = Number.NEGATIVE_INFINITY;
  let walkAt: number = Number.NEGATIVE_INFINITY;

  const spacing = (stream: RepeatStream, at: number): number => {
    presses = presses.filter((sent: number): boolean => at - sent < COMMAND_PACE.windowMs);
    const steering: boolean = stream === 'walk' && at - steerAt < COMMAND_PACE.crowdedMs;
    return steering || presses.length >= COMMAND_PACE.busyPresses ? COMMAND_PACE.crowdedMs : COMMAND_PACE.repeatMs;
  };

  return {
    due: (stream: RepeatStream, at: number): boolean => at - (stream === 'steer' ? steerAt : walkAt) >= spacing(stream, at),
    sent(stream: RepeatStream | null, at: number): void {
      if (stream === 'steer') steerAt = at;
      else if (stream === 'walk') walkAt = at;
      else presses.push(at);
    },
    restart(): void {
      steerAt = Number.NEGATIVE_INFINITY;
      walkAt = Number.NEGATIVE_INFINITY;
    },
  };
}
