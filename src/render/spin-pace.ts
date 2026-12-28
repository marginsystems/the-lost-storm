import { lapDelta, turnStep, type SpinStyle } from './spin-style.ts';

const PACE = {
  lap: Math.PI * 2,
  response: 9.5,
  releaseRate: Math.PI * 4,
  minDistance: 1.8,
  minRelease: 0.76,
  braking: 0.47,
  tap: 0.12,
  onset: 3,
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
  readonly ramp: number;
  elapsed: number;
}

export function coastSpin(yaw: number, facing: number, turned: number = Infinity, clearance: number = 0): SpinRelease {
  const arc: number = ((facing - yaw) % PACE.lap + PACE.lap) % PACE.lap;
  const distance: number = arc < PACE.minDistance + clearance ? arc + PACE.lap : arc;
  const travel: number = distance / PACE.releaseRate;
  const glide: number = Math.max(0, travel - PACE.braking / 2);
  const ramp: number = PACE.tap * Math.exp(-turned * PACE.onset);
  const duration: number = Math.max(PACE.minRelease, travel + PACE.braking / 2) + ramp / 2;
  return { start: yaw, distance, duration, glide, ramp, elapsed: 0 };
}

export function releaseYaw(release: SpinRelease, dt: number): number {
  release.elapsed = Math.min(release.duration, release.elapsed + dt);
  const { start, distance, elapsed, duration, glide, ramp } = release;
  const launch: number = Math.min(1, elapsed / PACE.tap);
  const travel: number = elapsed - ramp * launch * (1 - launch / 2);
  const span: number = duration - ramp / 2;
  const braking: number = Math.max(0, travel - glide);
  const u: number = braking / (span - glide);
  const progress: number = (2 * travel - braking * u * u * (2 - u)) / (span + glide);
  return start + distance * progress;
}
