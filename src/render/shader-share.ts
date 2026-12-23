import type { FramePacer } from './paced-work.ts';

export interface ShadersLeft {
  readonly compiling: number;
  readonly unused: number;
}

export const SHADER_SHARE = { everyFrames: 4 } as const;

export type ShaderReport = (done: number, total: number) => void;

export interface ShaderShare {
  readonly allAsked: () => void;
  readonly share: () => number;
}

export function createShaderShare(left: () => number): ShaderShare {
  let most: number | null = null;
  return {
    allAsked: (): void => {
      most = left();
    },
    share: (): number => {
      if (most === null) return 0;
      const now: number = left();
      most = Math.max(most, now);
      return most === 0 ? 1 : 1 - now / most;
    },
  };
}

export async function lookingOn(work: Promise<unknown>, look: () => void, pacer: FramePacer): Promise<void> {
  let working: boolean = true;
  const watch = async (frame: number): Promise<void> => {
    if (!working) return;
    if (frame % SHADER_SHARE.everyFrames === 0) look();
    await pacer.next();
    await watch(frame + 1);
  };
  void watch(0);
  try {
    await work;
  } finally {
    working = false;
  }
}

export async function lastShaders(work: () => Promise<void>, left: () => ShadersLeft, report: ShaderReport, pacer: FramePacer): Promise<void> {
  const shaders: ShaderShare = createShaderShare((): number => {
    const { compiling, unused } = left();
    return compiling + unused;
  });
  shaders.allAsked();
  report(0, 1);
  await lookingOn(work(), (): void => report(shaders.share(), 1), pacer);
  report(1, 1);
}
