import type { Content } from '../../sim/content/types.ts';
import type { Picture } from '../../sim/pictures.ts';
import { dropPictures } from '../../sim/pictures.ts';
import type { PrimeOwner } from '../three-kit/program-prime.ts';
import { primeNextProgram } from '../three-kit/program-prime.ts';
import type { FramedPicture } from './item-pictures.ts';
import { framedFor, pictureCacheKey } from './item-pictures.ts';
import type { FramePacer } from './paced-work.ts';

export function dropsToLearn(content: Content, rigs: readonly string[]): FramedPicture[] {
  const found: Map<string, FramedPicture> = new Map<string, FramedPicture>();
  for (const rig of rigs) {
    for (const picture of dropPictures(content, rig)) {
      const wanted: FramedPicture = framedFor(content, rig, picture);
      const key: string = pictureCacheKey(wanted.frame, picture);
      if (!found.has(key)) found.set(key, wanted);
    }
  }
  return [...found.values()];
}

export async function learnPaced(pictures: readonly FramedPicture[], learn: (frame: string, picture: Picture) => Promise<void>, pacer: FramePacer): Promise<void> {
  await pictures.reduce(
    (previous: Promise<void>, { frame, picture }: FramedPicture): Promise<void> => previous.then((): Promise<void> => pacer.next()).then((): Promise<void> => learn(frame, picture)),
    Promise.resolve(),
  );
}

export function primeReady(owner: PrimeOwner | null): number {
  return owner !== null && primeNextProgram(owner) ? 1 : 0;
}
