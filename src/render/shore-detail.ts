import type { MeshStandardMaterial } from 'three';
import { setRockFine } from './rock-weather.ts';

export const SHORE_DETAIL = {
  fineFrom: 1,
} as const;

export interface FineGround {
  setFine(fine: boolean): void;
}

export interface ShoreDetail {
  readonly fine: () => boolean;
  readonly show: (density: number) => void;
  readonly lend: <T>(density: number, work: () => T) => T;
}

export function createShoreDetail(phone: boolean, ground: FineGround | null, rocks: () => readonly MeshStandardMaterial[]): ShoreDetail {
  let fine: boolean = !phone;
  const lay = (next: boolean): void => {
    fine = next;
    ground?.setFine(next);
    for (const rock of rocks()) setRockFine(rock, next);
  };
  const wanted = (density: number): boolean => !phone && density >= SHORE_DETAIL.fineFrom;
  return {
    fine: (): boolean => fine,
    show: (density: number): void => lay(wanted(density)),
    lend: <T>(density: number, work: () => T): T => {
      const now: boolean = fine;
      lay(wanted(density));
      try {
        return work();
      } finally {
        lay(now);
      }
    },
  };
}
