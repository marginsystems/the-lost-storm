export const NUMBER_THROW = {
  along: 30,
  alongHard: 52,
  rise: 40,
  riseHard: 58,
  scatter: 14,
  settledFrom: 24,
  hardFrom: 0.4,
} as const;

export interface Blow {
  readonly x: number;
  readonly z: number;
  readonly weight: number;
}

export interface NumberThrow {
  readonly x: number;
  readonly y: number;
}

export function landsHard(blow: Blow | undefined): boolean {
  return blow !== undefined && blow.weight >= NUMBER_THROW.hardFrom;
}

export function numberThrow(heading: number, weight: number, roll: number): NumberThrow {
  const hard: number = Math.min(1, Math.max(0, weight));
  const side: number = Math.min(1, Math.max(-1, heading / NUMBER_THROW.settledFrom));
  const scatter: number = (roll - 0.5) * 2 * NUMBER_THROW.scatter;
  const across: number = side * (NUMBER_THROW.along + (NUMBER_THROW.alongHard - NUMBER_THROW.along) * hard) + scatter;
  return {
    x: heading === 0 ? across : Math.sign(heading) * Math.abs(across),
    y: -(NUMBER_THROW.rise + (NUMBER_THROW.riseHard - NUMBER_THROW.rise) * hard) + scatter * 0.3,
  };
}
