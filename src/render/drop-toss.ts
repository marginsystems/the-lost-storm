import type { Object3D } from 'three';
import type { GroundItem } from '../../sim/world/types.ts';
import type { FindCompiler } from './find-ready.ts';
import { TOSS } from './loot-toss.ts';

export const DROP_TOSS = { longestHold: 1.2, longestBare: 8 } as const;

export type TossAge = (ground: GroundItem) => number;

interface Toss {
  held: boolean;
  bare: boolean;
  waited: number;
}

interface Preparing {
  done: boolean;
}

export interface DropTosses {
  readonly age: TossAge;
  readonly unseen: (ground: GroundItem) => boolean;
  readonly bare: (ground: GroundItem) => boolean;
  out(ground: GroundItem, ready: () => boolean): boolean;
  prepared(model: Object3D): boolean;
  keep(lying: ReadonlySet<number>): void;
  forgetPrepared(): void;
}

export function ownAge(ground: GroundItem): number {
  return ground.age;
}

export function waitsToFly(ground: GroundItem): boolean {
  return ground.content.kind === 'item' && ground.find === null && ground.age < TOSS.flight;
}

export function createDropTosses(compile: FindCompiler | null): DropTosses {
  const tosses: Map<number, Toss> = new Map<number, Toss>();
  const preparing: Map<Object3D, Preparing> = new Map<Object3D, Preparing>();
  return {
    unseen: (ground: GroundItem): boolean => tosses.get(ground.id)?.held ?? waitsToFly(ground),
    bare: (ground: GroundItem): boolean => tosses.get(ground.id)?.bare === true,
    age(ground: GroundItem): number {
      const toss: Toss | undefined = tosses.get(ground.id);
      if (toss === undefined) return ground.age;
      return toss.held ? 0 : ground.age - toss.waited;
    },
    out(ground: GroundItem, ready: () => boolean): boolean {
      const toss: Toss | undefined = tosses.get(ground.id);
      if (toss === undefined) {
        const held: boolean = waitsToFly(ground);
        tosses.set(ground.id, { held, bare: held, waited: 0 });
        return !held;
      }
      if (toss.bare) toss.bare = !ready() && ground.age < DROP_TOSS.longestBare;
      if (!toss.held) {
        if (ground.age < toss.waited) toss.waited = 0;
        return true;
      }
      toss.held = toss.bare && ground.age < DROP_TOSS.longestHold;
      toss.waited = ground.age;
      return !toss.held;
    },
    prepared(model: Object3D): boolean {
      if (compile === null) return true;
      const known: Preparing | undefined = preparing.get(model);
      if (known !== undefined) return known.done;
      const started: Preparing = { done: false };
      preparing.set(model, started);
      const finish = (): void => {
        started.done = true;
      };
      void compile(model).then(finish, finish);
      return false;
    },
    keep(lying: ReadonlySet<number>): void {
      for (const id of tosses.keys()) if (!lying.has(id)) tosses.delete(id);
    },
    forgetPrepared(): void {
      preparing.clear();
    },
  };
}
