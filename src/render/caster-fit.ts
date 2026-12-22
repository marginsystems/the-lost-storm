import type { BufferGeometry, Matrix4, SkinnedMesh } from 'three';
import type { Work } from '../../sim/work.ts';
import type { CasterCache, CasterPiece } from './shadow-caster.ts';
import { casterGeometry, casterWork, fitCaster } from './shadow-caster.ts';

export interface CasterFitDeps {
  readonly caster: SkinnedMesh;
  readonly cache: CasterCache;
  readonly anchorBind: Matrix4;
  readonly unshape: (caster: SkinnedMesh) => void;
  readonly reshape: (caster: SkinnedMesh) => void;
}

export interface CasterFit {
  want(key: string, pieces: readonly CasterPiece[]): void;
  step(): void;
  dispose(): void;
}

interface Shaping {
  readonly key: string;
  readonly work: Work<BufferGeometry>;
}

export function createCasterFit(deps: CasterFitDeps): CasterFit {
  const { caster, cache, anchorBind } = deps;
  let fitted: string | null = null;
  let shaping: Shaping | null = null;
  let inPlay: boolean = false;
  const fit = (key: string, build: () => BufferGeometry): void => {
    const before: string | null = fitted;
    fitted = key;
    shaping = null;
    deps.unshape(caster);
    fitCaster(caster, cache.take(key, build));
    deps.reshape(caster);
    if (before !== null) cache.leave(before);
  };
  return {
    want(key: string, pieces: readonly CasterPiece[]): void {
      if (key === (shaping?.key ?? fitted)) return;
      if (key === fitted) {
        shaping = null;
        return;
      }
      if (inPlay && !cache.has(key)) shaping = { key, work: casterWork(pieces, anchorBind) };
      else fit(key, (): BufferGeometry => casterGeometry(pieces, anchorBind));
    },
    step(): void {
      inPlay = true;
      if (shaping === null) return;
      const { key, work }: Shaping = shaping;
      const step: IteratorResult<void, BufferGeometry> = work.next();
      if (step.done !== true) return;
      const made: BufferGeometry = step.value;
      fit(key, (): BufferGeometry => made);
    },
    dispose(): void {
      shaping = null;
      if (fitted !== null) cache.leave(fitted);
      fitted = null;
    },
  };
}
