import { Mesh, type Object3D } from 'three';
import type { WearableDef } from '../../sim/content/types.ts';

export type HairCover = 'none' | 'hood' | 'helmet';

type HairRule = Pick<WearableDef, 'covers' | 'showsFringe'>;

interface Tuck {
  readonly influences: number[];
  readonly index: number;
}

export interface CoveredHair {
  cover(): HairCover;
  wear(worn: readonly HairRule[]): void;
}

const HAIR = { long: 'hair', crown: 'hair_crown', hood: 'hair_hood', tucked: 'MageHairHelm' } as const;

export function hairCoverOf(worn: readonly HairRule[]): HairCover {
  const over: readonly HairRule[] = worn.filter(({ covers }: HairRule): boolean => covers.includes('hair'));
  if (over.length === 0) return 'none';
  return over.every(({ showsFringe }: HairRule): boolean => showsFringe === true) ? 'hood' : 'helmet';
}

export function createCoveredHair(model: Object3D | null): CoveredHair {
  const long: Object3D | undefined = model?.getObjectByName(HAIR.long);
  const crown: Object3D | undefined = model?.getObjectByName(HAIR.crown);
  const hood: Object3D | undefined = model?.getObjectByName(HAIR.hood);
  const tucks: Tuck[] = [];
  model?.traverse((node: Object3D): void => {
    if (!(node instanceof Mesh)) return;
    const influences: number[] | undefined = node.morphTargetInfluences;
    const index: number | undefined = node.morphTargetDictionary?.[HAIR.tucked];
    if (influences !== undefined && index !== undefined) tucks.push({ influences, index });
  });
  let cover: HairCover = 'none';
  return {
    cover: (): HairCover => cover,
    wear(worn: readonly HairRule[]): void {
      const next: HairCover = model === null ? 'none' : hairCoverOf(worn);
      if (next === cover) return;
      cover = next;
      const open: boolean = cover === 'none';
      if (long !== undefined) long.visible = open || tucks.length > 0;
      if (crown !== undefined) crown.visible = open;
      if (hood !== undefined) hood.visible = cover === 'hood';
      for (const { influences, index } of tucks) influences[index] = Number(!open);
    },
  };
}
