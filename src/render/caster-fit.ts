import type { BufferGeometry, Matrix4, SkinnedMesh } from 'three';
import type { Work } from '../../sim/work.ts';
import type { CasterCache, CasterPiece, SimplifyLimit } from './shadow-caster.ts';
import { casterGeometry, casterWork, fitCaster } from './shadow-caster.ts';

export interface CasterFitDeps {
  readonly caster: SkinnedMesh;
  readonly cache: CasterCache;
  readonly anchorBind: Matrix4;
  readonly limit?: SimplifyLimit | undefined;
  readonly unshape: (caster: SkinnedMesh) => void;
  readonly reshape: (caster: SkinnedMesh) => void;
}

export interface CasterFit {
  want(key: string, pieces: readonly CasterPiece[]): void;
  step(): void;
  dispose(): void;
}

interface Asked {
  readonly key: string;
  readonly pieces: readonly CasterPiece[];
}

interface Shaping {
  readonly key: string;
  readonly work: Work<BufferGeometry>;
}

export const WAKING = { patience: 400, slices: 4 } as const;

interface Turn {
  holder: CasterFit | null;
  waited: number;
}

const turn: Turn = { holder: null, waited: 0 };

function takesTurn(fit: CasterFit): boolean {
  if (turn.holder !== null && turn.holder !== fit && turn.waited < WAKING.patience) {
    turn.waited += 1;
    return false;
  }
  turn.holder = fit;
  turn.waited = 0;
  return true;
}

function endTurn(fit: CasterFit): void {
  if (turn.holder === fit) turn.holder = null;
}

let drawn: boolean = true;

export function castBodyShadows(on: boolean): void {
  drawn = on;
}

export function createCasterFit(deps: CasterFitDeps): CasterFit {
  const { caster, cache, anchorBind, limit } = deps;
  let fitted: string | null = null;
  let shaping: Shaping | null = null;
  let asked: Asked | null = null;
  let inPlay: boolean = false;
  const fit = (key: string, build: () => BufferGeometry): void => {
    const before: string | null = fitted;
    fitted = key;
    shaping = null;
    deps.unshape(caster);
    fitCaster(caster, cache.take(key, build));
    deps.reshape(caster);
    caster.visible = true;
    if (before !== null) cache.leave(before);
  };
  const start = (key: string, pieces: readonly CasterPiece[]): void => {
    asked = null;
    if (key === (shaping?.key ?? fitted)) return;
    if (key === fitted) {
      shaping = null;
      return;
    }
    if (inPlay && !cache.has(key)) shaping = { key, work: casterWork(pieces, anchorBind, limit) };
    else fit(key, (): BufferGeometry => casterGeometry(pieces, anchorBind, limit));
  };
  const own: CasterFit = {
    want(key: string, pieces: readonly CasterPiece[]): void {
      if (drawn) {
        start(key, pieces);
        return;
      }
      shaping = null;
      asked = { key, pieces };
      caster.visible = fitted !== null;
    },
    step(): void {
      inPlay = true;
      if (asked !== null && drawn && (cache.has(asked.key) || takesTurn(own))) start(asked.key, asked.pieces);
      if (shaping === null || !drawn) {
        endTurn(own);
        return;
      }
      const { key, work }: Shaping = shaping;
      const slices: number = turn.holder === own ? WAKING.slices : 1;
      if (turn.holder === own) turn.waited = 0;
      for (let slice: number = 0; slice < slices; slice += 1) {
        const step: IteratorResult<void, BufferGeometry> = work.next();
        if (step.done !== true) continue;
        const made: BufferGeometry = step.value;
        fit(key, (): BufferGeometry => made);
        return;
      }
    },
    dispose(): void {
      shaping = null;
      asked = null;
      if (fitted !== null) cache.leave(fitted);
      fitted = null;
      endTurn(own);
    },
  };
  return own;
}
