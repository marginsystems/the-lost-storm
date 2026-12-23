import type { Material } from 'three';
import type { BringsNew, DrawnPrograms } from '../three-kit/drawn-programs.ts';

export const WARM_LOOKS = { knownWeight: 0.05 } as const;

export interface LooksSeen {
  readonly fresh: number;
  readonly weight: number;
}

export interface WarmLooks {
  readonly asked: (materials: readonly Material[]) => void;
  readonly allAsked: () => void;
  readonly total: () => number;
  readonly unseen: (materials: readonly Material[]) => readonly Material[];
  readonly countNew: (materials: readonly Material[]) => number;
  readonly see: (materials: readonly Material[]) => void;
  readonly seen: () => LooksSeen;
}

export const NO_LOOKS: LooksSeen = { fresh: 0, weight: 0 };

export function looksBetween(before: LooksSeen, after: LooksSeen): LooksSeen {
  return { fresh: after.fresh - before.fresh, weight: after.weight - before.weight };
}

export function createWarmLooks(drawnWith: DrawnPrograms | undefined): WarmLooks {
  const bringsNew: BringsNew = drawnWith?.newcomers() ?? ((): boolean => true);
  const met: Set<Material> = new Set<Material>();
  const weights: Map<Material, number> = new Map<Material, number>();
  let every: boolean = false;
  let total: number = 0;
  let fresh: number = 0;
  let weight: number = 0;
  const weigh = (material: Material): number => {
    const known: number | undefined = weights.get(material);
    if (known !== undefined) return known;
    const heavy: number = bringsNew(material) ? 1 : WARM_LOOKS.knownWeight;
    weights.set(material, heavy);
    total += heavy;
    return heavy;
  };
  return {
    asked: (materials: readonly Material[]): void => {
      for (const material of materials) weigh(material);
    },
    allAsked: (): void => {
      every = true;
    },
    total: (): number => (every ? total : Infinity),
    unseen: (materials: readonly Material[]): readonly Material[] => materials.filter((material: Material): boolean => !met.has(material)),
    countNew: (materials: readonly Material[]): number => materials.filter((material: Material): boolean => weigh(material) === 1).length,
    see: (materials: readonly Material[]): void => {
      for (const material of materials) {
        if (met.has(material)) continue;
        met.add(material);
        const heavy: number = weigh(material);
        weight += heavy;
        if (heavy === 1) fresh += 1;
      }
    },
    seen: (): LooksSeen => ({ fresh, weight }),
  };
}
