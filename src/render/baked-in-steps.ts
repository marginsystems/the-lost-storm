import type { DryRenderer } from '../three-kit/dry-draw.ts';
import { compileWhatDraws } from '../three-kit/dry-draw.ts';
import type { PrimeOwner } from '../three-kit/program-prime.ts';
import { primeNextProgram } from '../three-kit/program-prime.ts';
import type { FramePacer } from './paced-work.ts';

export interface Baked {
  readonly dispose: () => void;
}

async function primeAll(owner: PrimeOwner, pacer: FramePacer): Promise<void> {
  await pacer.next();
  if (primeNextProgram(owner)) await primeAll(owner, pacer);
}

export async function bakedInSteps<T extends Baked>(renderer: DryRenderer & PrimeOwner, bake: () => T, pacer: FramePacer, temporary: readonly Baked[] = []): Promise<T> {
  try {
    await compileWhatDraws(renderer, (): boolean => false, (): void => bake().dispose());
    await primeAll(renderer, pacer);
    return bake();
  } finally {
    for (const resource of temporary) resource.dispose();
  }
}
