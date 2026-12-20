import type { Picture } from '../../sim/pictures.ts';
import type { PrimeOwner } from '../three-kit/program-prime.ts';
import { primeNextProgram } from '../three-kit/program-prime.ts';
import type { FramePacer } from './paced-work.ts';

export async function learnPaced(pictures: readonly Picture[], frames: ReadonlySet<string>, learn: (frame: string, picture: Picture) => Promise<void>, pacer: FramePacer): Promise<void> {
  let pending: Promise<void> = Promise.resolve();
  let first: boolean = true;
  for (const frame of frames) {
    const batch: readonly Picture[] = first ? pictures : pictures.filter((picture: Picture): boolean => picture.source.kind === 'worn');
    pending = batch.reduce(
      (previous: Promise<void>, picture: Picture): Promise<void> => previous.then((): Promise<void> => pacer.next()).then((): Promise<void> => learn(frame, picture)),
      pending,
    );
    first = false;
  }
  await pending;
}

export function primeReady(owner: PrimeOwner | null): number {
  return owner !== null && primeNextProgram(owner) ? 1 : 0;
}
