export const TOSS = {
  flight: 0.44,
  height: 2.5,
  bounces: [
    { time: 0.23, height: 0.4 },
    { time: 0.15, height: 0.13 },
    { time: 0.09, height: 0.03 },
  ],
  flightReach: 0.84,
  spinTurns: 1.25,
  spinEase: 1.5,
  wobble: 0.42,
  wobbleRate: 27,
  wobbleFade: 7,
  strengths: [1, 0.34, 0.12],
  rest: 1.25,
} as const;

export interface TossPose {
  readonly share: number;
  readonly height: number;
  readonly tilt: number;
  readonly roll: number;
}

export const AT_REST: TossPose = { share: 1, height: 0, tilt: 0, roll: 0 };

const FULL_TURN: number = Math.PI * 2;

function arch(t: number, height: number): number {
  return 4 * height * t * (1 - t);
}

function bounceHeight(since: number): number {
  let left: number = since;
  for (const bounce of TOSS.bounces) {
    if (left < bounce.time) return arch(left / bounce.time, bounce.height);
    left -= bounce.time;
  }
  return 0;
}

const BOUNCE_TIME: number = TOSS.bounces.reduce((sum: number, bounce: { readonly time: number }): number => sum + bounce.time, 0);

export function tossPose(age: number, seed: number): TossPose {
  if (age >= TOSS.rest) return AT_REST;
  if (age < TOSS.flight) {
    const t: number = Math.max(0, age) / TOSS.flight;
    const left: number = Math.pow(1 - t, TOSS.spinEase);
    return { share: TOSS.flightReach * t, height: arch(t, TOSS.height), tilt: -left * TOSS.spinTurns * FULL_TURN, roll: 0 };
  }
  const since: number = age - TOSS.flight;
  const slide: number = Math.min(1, since / BOUNCE_TIME);
  const swing: number = TOSS.wobble * Math.exp(-TOSS.wobbleFade * since) * Math.sin(TOSS.wobbleRate * since) * (1 - slide * slide * slide);
  return { share: 1 - (1 - TOSS.flightReach) * (1 - slide) * (1 - slide), height: bounceHeight(since), tilt: swing, roll: swing * (seed * 2 - 1) * 0.8 };
}

export function impactIn(before: number, after: number): number {
  let at: number = TOSS.flight;
  for (const [index, strength] of TOSS.strengths.entries()) {
    if (before < at && after >= at) return strength;
    at += TOSS.bounces[index]?.time ?? 0;
  }
  return 0;
}
