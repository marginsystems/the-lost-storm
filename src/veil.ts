import { within } from './bounded-wait.ts';
import { createBrowserTimers } from './browser-timers.ts';
import type { StormCover } from './cover/storm-cover.ts';
import { createStormCover } from './cover/storm-cover.ts';
import type { Veil } from './transition.ts';
import { isLight } from './transition.ts';

export const VEIL = {
  fallbackMs: 900,
  coverClass: 'on',
} as const;

async function arrived(elements: readonly HTMLElement[]): Promise<void> {
  const moves: Animation[] = elements.flatMap((element: HTMLElement): Animation[] => element.getAnimations());
  await within(Promise.allSettled(moves.map((move: Animation): Promise<Animation> => move.finished)), createBrowserTimers(), VEIL.fallbackMs);
}

export function createVeil(element: HTMLElement): Veil {
  const storm: StormCover = createStormCover(element);
  return {
    async cover(colour: string | null): Promise<void> {
      storm.dress(colour, isLight(colour));
      storm.progress(0);
      element.classList.add(VEIL.coverClass);
      await arrived([storm.base]);
    },
    progress: storm.progress,
    async lift(): Promise<void> {
      storm.progress(1);
      element.classList.remove(VEIL.coverClass);
      await arrived([storm.base, ...storm.banks]);
    },
  };
}
