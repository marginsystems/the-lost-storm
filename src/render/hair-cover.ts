import type { WearableDef } from '../../sim/content/types.ts';

export type HairCover = 'none' | 'hood' | 'helmet';

export function hairCoverOf(worn: readonly Pick<WearableDef, 'covers' | 'showsFringe'>[]): HairCover {
  const over: readonly Pick<WearableDef, 'covers' | 'showsFringe'>[] = worn.filter(({ covers }): boolean => covers.includes('hair'));
  if (over.length === 0) return 'none';
  return over.every(({ showsFringe }): boolean => showsFringe === true) ? 'hood' : 'helmet';
}
