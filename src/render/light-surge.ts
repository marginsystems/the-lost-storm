export const LIGHT_SURGE = {
  rate: 6.4,
  swing: 10.5,
  startHeight: 0.12,
  flare: 1.9,
  flareFade: 4.6,
  settled: 2.4,
} as const;

export interface Surge {
  readonly height: number;
  readonly glow: number;
}

export const CALM_SURGE: Surge = { height: 1, glow: 1 };

export function surgeAt(age: number): Surge {
  if (age >= LIGHT_SURGE.settled) return CALM_SURGE;
  const t: number = Math.max(0, age);
  const fall: number = Math.exp(-LIGHT_SURGE.rate * t);
  const wave: number = Math.cos(LIGHT_SURGE.swing * t) + (LIGHT_SURGE.rate / LIGHT_SURGE.swing) * Math.sin(LIGHT_SURGE.swing * t);
  return { height: 1 - (1 - LIGHT_SURGE.startHeight) * fall * wave, glow: 1 + LIGHT_SURGE.flare * Math.exp(-LIGHT_SURGE.flareFade * t) };
}
