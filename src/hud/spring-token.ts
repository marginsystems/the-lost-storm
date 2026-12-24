import { durationMs } from './overlays.ts';

export interface Spring {
  readonly ms: number;
  readonly stops: readonly number[];
}

export interface Glide {
  readonly from: number;
  readonly to: number;
  readonly since: number;
}

export const PLAIN_SPRING: Spring = { ms: 520, stops: [0, 0.355, 0.713, 0.888, 0.96, 1] };

const CURVE: RegExp = /^linear\((.*)\)$/s;

export function springStops(curve: string): readonly number[] {
  const inside: string | undefined = CURVE.exec(curve.trim())?.[1];
  const stops: readonly number[] = inside === undefined ? [] : inside.split(',').map((stop: string): number => Number.parseFloat(stop));
  return stops.length > 1 && stops.every((stop: number): boolean => Number.isFinite(stop)) ? stops : PLAIN_SPRING.stops;
}

export function readSpring(style: CSSStyleDeclaration, token: string): Spring {
  return { ms: durationMs(style.getPropertyValue(`${token}-ms`)) ?? PLAIN_SPRING.ms, stops: springStops(style.getPropertyValue(token)) };
}

export function springAt(spring: Spring, elapsed: number): number {
  const last: number = spring.stops.length - 1;
  const at: number = Math.min(1, Math.max(0, elapsed / spring.ms)) * last;
  const before: number = spring.stops[Math.floor(at)] ?? 1;
  const after: number = spring.stops[Math.ceil(at)] ?? before;
  return before + (after - before) * (at - Math.floor(at));
}

export function glideAt(glide: Glide, spring: Spring, now: number): number {
  return glide.from + (glide.to - glide.from) * springAt(spring, now - glide.since);
}

export function glideTo(glide: Glide, to: number, spring: Spring, now: number): Glide {
  return glide.to === to ? glide : { from: glideAt(glide, spring, now), to, since: now };
}

export function gliding(glide: Glide, spring: Spring, now: number): boolean {
  return glide.from !== glide.to && now - glide.since < spring.ms;
}
