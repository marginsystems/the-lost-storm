export const WARM_SHARE = { shaders: 0.3, uploads: 0.1, looks: 0.6 } as const;

export interface WarmWork {
  readonly uploads: number;
  readonly looks: () => number;
  readonly shaders: (() => number) | null;
}

export interface WarmShare {
  readonly uploaded: () => void;
  readonly looked: (weight: number) => void;
  readonly share: () => number;
}

interface WarmPart {
  readonly weight: number;
  readonly done: number;
}

function portion(done: number, all: number): number {
  return all === 0 ? 1 : done / all;
}

export function createWarmShare({ uploads, looks, shaders }: WarmWork): WarmShare {
  let sent: number = 0;
  let seen: number = 0;
  const parts = (all: number): readonly WarmPart[] => [
    { weight: shaders === null ? 0 : WARM_SHARE.shaders, done: shaders?.() ?? 0 },
    { weight: uploads === 0 ? 0 : WARM_SHARE.uploads, done: portion(sent, uploads) },
    { weight: all === 0 ? 0 : WARM_SHARE.looks, done: portion(seen, all) },
  ];
  return {
    uploaded: (): void => {
      sent += 1;
    },
    looked: (weight: number): void => {
      seen += weight;
    },
    share: (): number => {
      let whole: number = 0;
      let done: number = 0;
      for (const part of parts(looks())) {
        whole += part.weight;
        done += part.weight * Math.min(1, part.done);
      }
      return whole === 0 ? 1 : done / whole;
    },
  };
}
