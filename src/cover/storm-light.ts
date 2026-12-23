export type Rgb = readonly [number, number, number];

export const STORM_LIGHT = {
  silver: [226, 231, 238],
  night: [178, 207, 241],
  brightest: 244,
  tint: 0.46,
  depth: 0.52,
  steps: 28,
  picture: 128,
  fall: [
    [0, 1],
    [0.1, 0.95],
    [0.22, 0.8],
    [0.35, 0.58],
    [0.49, 0.37],
    [0.64, 0.19],
    [0.82, 0.06],
    [1, 0],
  ],
} as const;

export type LightBrush = Pick<CanvasRenderingContext2D, 'clearRect' | 'createRadialGradient' | 'fillRect' | 'fillStyle'>;

export function paintLight(brush: LightBrush, [red, green, blue]: Rgb): void {
  const { picture, fall } = STORM_LIGHT;
  const middle: number = picture / 2;
  const glow: CanvasGradient = brush.createRadialGradient(middle, middle, 0, middle, middle, middle);
  for (const [at, alpha] of fall) glow.addColorStop(at, `rgb(${red} ${green} ${blue} / ${alpha})`);
  brush.clearRect(0, 0, picture, picture);
  brush.fillStyle = glow;
  brush.fillRect(0, 0, picture, picture);
}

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
