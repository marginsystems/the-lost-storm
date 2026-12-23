export type Rgb = readonly [number, number, number];

export const STORM_LIGHT = {
  silver: [226, 231, 238],
  night: [178, 207, 241],
  brightest: 244,
  tint: 0.46,
  depth: 0.52,
  steps: 14,
} as const;

function channels(colour: string): Rgb | null {
  const digits: string | undefined = /^#([0-9a-f]{6})$/i.exec(colour.trim())?.[1];
  if (digits === undefined) return null;
  const read = (from: number): number => Number.parseInt(digits.slice(from, from + 2), 16);
  return [read(0), read(2), read(4)];
}

export function lightWithin(colour: string | null): Rgb {
  const { silver, night, brightest, tint } = STORM_LIGHT;
  const own: Rgb | null = colour === null ? null : channels(colour);
  const strongest: number = own === null ? 0 : Math.max(...own);
  if (own === null || strongest === 0) return night;
  const lift: number = brightest / strongest;
  const mixed = (channel: 0 | 1 | 2): number => Math.round(silver[channel] + (own[channel] * lift - silver[channel]) * tint);
  return [mixed(0), mixed(1), mixed(2)];
}

export function depthOf(colour: string | null): string {
  const own: Rgb | null = colour === null ? null : channels(colour);
  if (own === null) return '';
  return `rgb(${own.map((channel: number): number => Math.round(channel * STORM_LIGHT.depth)).join(' ')})`;
}

export function lightStep(share: number, steps: number = STORM_LIGHT.steps): number {
  if (share >= 1) return 1;
  return Math.floor(Math.max(0, share) * steps) / steps;
}
