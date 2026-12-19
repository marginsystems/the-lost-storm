export const RESOLUTIONS = ['auto', '1', '1.5', '2', 'native'] as const;
export const SAMPLES = ['auto', 'off', '2', '4'] as const;
export const FILTERS = ['auto', 'off', 'fxaa', 'taa'] as const;
export const SHADOWS = ['auto', 'off', '1024', '2048'] as const;
export const BLOOM = ['auto', 'off', 'on'] as const;

export interface Display {
  readonly resolution: (typeof RESOLUTIONS)[number];
  readonly samples: (typeof SAMPLES)[number];
  readonly filter: (typeof FILTERS)[number];
  readonly shadows: (typeof SHADOWS)[number];
  readonly bloom: (typeof BLOOM)[number];
}

export const AUTO_DISPLAY: Display = { resolution: 'auto', samples: 'auto', filter: 'auto', shadows: 'auto', bloom: 'auto' };

export function readDisplay(value: unknown): Display | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const choice = <T extends string>(key: keyof Display, list: readonly T[]): T | undefined => {
    const raw: unknown = Object.entries(value).find(([name]: [string, unknown]): boolean => name === key)?.[1];
    return list.find((item: T): boolean => item === raw);
  };
  return {
    resolution: choice('resolution', RESOLUTIONS) ?? 'auto',
    samples: choice('samples', SAMPLES) ?? 'auto',
    filter: choice('filter', FILTERS) ?? 'auto',
    shadows: choice('shadows', SHADOWS) ?? 'auto',
    bloom: choice('bloom', BLOOM) ?? 'auto',
  };
}

export function displayRatio(mode: Display['resolution'], automatic: number, density: number): number {
  if (mode === 'auto') return automatic;
  return mode === 'native' ? density : Number(mode);
}

export function supportedSamples(mode: Display['samples'], automatic: number, supported: readonly number[]): number {
  const requested: number = mode === 'auto' ? automatic : mode === 'off' ? 0 : Number(mode);
  if (requested === 0) return 0;
  const valid: number[] = supported.filter((count: number): boolean => count > 1);
  const above: number[] = valid.filter((count: number): boolean => count >= requested);
  return above.length > 0 ? Math.min(...above) : Math.max(0, ...valid);
}
