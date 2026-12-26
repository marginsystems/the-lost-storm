import { lapDelta, turnStep, type SpinStyle } from './spin-style.ts';

const PACE = {
  lap: Math.PI * 2,
  response: 16,
  releaseRate: Math.PI * 4,
  minRelease: 0.09,
  maxRelease: 0.62,
} as const;

export interface SpinPace {
  step(dt: number, angle: number, speed: number, share: number): number;
  clear(): void;
}

export function createSpinPace(style: SpinStyle): SpinPace {
  let last: number | null = null;
  let phase: number = 0;
  let rate: number = 0;
  return {
    step(dt: number, angle: number, speed: number, share: number): number {
      if (style.maxLaps === undefined) {
        phase += turnStep(style, last === null ? 0 : lapDelta(last, angle), share);
        last = angle;
        return phase;
      }
      const target: number = Math.min(PACE.lap * style.maxLaps, turnStep(style, speed, share));
      const change: number = (target - rate) * -Math.expm1(-PACE.response * dt);
      phase += target * dt - change / PACE.response;
      rate += change;
      return phase;
    },
    clear(): void {
      last = null;
      phase = 0;
      rate = 0;
    },
  };
}

export interface SpinRelease {
  readonly start: number;
  readonly distance: number;
  readonly duration: number;
  readonly glide: number;
  elapsed: number;
}

export function coastSpin(yaw: number, facing: number): SpinRelease {
  const distance: number = ((facing - yaw) % PACE.lap + PACE.lap) % PACE.lap;
  const travel: number = distance / PACE.releaseRate;
  const duration: number = Math.min(PACE.maxRelease, Math.max(PACE.minRelease, 2 * travel));
  const glide: number = Math.max(0, 2 * travel - duration);
  return { start: yaw, distance, duration, glide, elapsed: 0 };
}

export function releaseYaw(release: SpinRelease, dt: number): number {
  release.elapsed = Math.min(release.duration, release.elapsed + dt);
  const { start, distance, elapsed, duration, glide } = release;
  const braking: number = Math.max(0, elapsed - glide);
  const progress: number = (2 * elapsed - braking * braking / (duration - glide)) / (duration + glide);
  return start + distance * progress;
}
