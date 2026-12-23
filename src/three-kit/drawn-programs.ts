import type { Material } from 'three';
import type { MaterialKeeper } from './compile-ready.ts';
import { programsOf } from './compile-ready.ts';

export type BringsNew = (material: Material) => boolean;

export interface DrawnPrograms {
  readonly newcomers: () => BringsNew;
  readonly drew: (material: Material) => void;
}

function isProgram(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

export function createDrawnPrograms(owner: MaterialKeeper): DrawnPrograms {
  const drawn: WeakSet<object> = new WeakSet<object>();
  return {
    newcomers: (): BringsNew => {
      const claimed: WeakSet<object> = new WeakSet<object>();
      return (material: Material): boolean => {
        const fresh: readonly object[] = programsOf(owner, material)
          .filter(isProgram)
          .filter((program: object): boolean => !drawn.has(program) && !claimed.has(program));
        for (const program of fresh) claimed.add(program);
        return fresh.length > 0;
      };
    },
    drew: (material: Material): void => {
      for (const program of programsOf(owner, material).filter(isProgram)) drawn.add(program);
    },
  };
}
