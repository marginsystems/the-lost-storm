import type { Camera, Object3D, Scene, Texture } from 'three';
import type { Condition } from '../../sim/content/condition-types.ts';
import type { ZoneEncounter } from '../../sim/content/story-types.ts';
import type { ItemBaseDef } from '../../sim/content/types.ts';
import { allHold } from '../../sim/world/conditions.ts';
import type { World } from '../../sim/world/types.ts';
import { warmRootsInTurn, type MomentCompiler } from './moment-warm.ts';
import { browserPacer, type FramePacer } from './paced-work.ts';

export const FIND_READY = { longestHold: 1.5 } as const;

export type FindCompiler = (model: Object3D) => Promise<void>;

export interface FindStage extends MomentCompiler {
  readonly scene: Scene;
  readonly camera: Camera;
}

export interface FindReady {
  step(world: World, dt: number): void;
  ready(base: string): boolean;
}

export interface FindReadyDeps {
  readonly model: (world: World, base: ItemBaseDef) => Object3D | null;
  readonly compile: FindCompiler;
}

interface Preparing {
  held: number;
  done: boolean;
}

export function heroFinds(world: World): ItemBaseDef[] {
  const finds: Map<string, ItemBaseDef> = new Map<string, ItemBaseDef>();
  for (const met of world.zone.void?.encounters ?? []) {
    if (met.find.type !== 'item' || !forThisHero(world, met)) continue;
    const base: ItemBaseDef | undefined = world.content.itemBases.get(met.find.item);
    if (base !== undefined) finds.set(base.id, base);
  }
  return [...finds.values()];
}

function forThisHero(world: World, met: ZoneEncounter): boolean {
  return allHold(world, met.when.filter((condition: Condition): boolean => condition.type === 'hero'));
}

export function createFindReady({ model, compile }: FindReadyDeps): FindReady {
  const preparing: Map<string, Preparing> = new Map<string, Preparing>();
  let zone: string | null = null;
  const begin = (base: string, root: Object3D): Preparing => {
    const started: Preparing = { held: 0, done: false };
    preparing.set(base, started);
    const finish = (): void => {
      started.done = true;
    };
    void compile(root).then(finish, finish);
    return started;
  };
  return {
    step(world: World, dt: number): void {
      if (zone !== world.zone.id) {
        preparing.clear();
        zone = world.zone.id;
      }
      if (world.zone.void === null) return;
      for (const base of heroFinds(world)) {
        const known: Preparing | undefined = preparing.get(base.id);
        if (known !== undefined) {
          known.held += dt;
          continue;
        }
        const root: Object3D | null = model(world, base);
        if (root !== null) begin(base.id, root);
      }
    },
    ready(base: string): boolean {
      const known: Preparing | undefined = preparing.get(base);
      return known === undefined || known.done || known.held >= FIND_READY.longestHold;
    },
  };
}

export interface FindQueue {
  readonly compile: FindCompiler;
  readonly flush: () => void;
}

export function findCompiler(stage: FindStage, pacer: FramePacer = browserPacer()): FindQueue {
  const uploaded: WeakMap<Texture, number> = new WeakMap<Texture, number>();
  const pending: Set<Object3D> = new Set();
  let batch: Promise<void> | null = null;
  let start: ((work: Promise<void>) => void) | null = null;
  const prepare = (models: Object3D[]): Promise<void> => warmRootsInTurn(stage, models, stage.camera, stage.scene, uploaded, pacer);
  return {
    compile(model: Object3D): Promise<void> {
      if (model.getObjectByProperty('isLight', true) !== undefined) return prepare([model]);
      pending.add(model);
      batch ??= new Promise<void>((resolve: (work: Promise<void>) => void): void => {
        start = resolve;
      });
      return batch;
    },
    flush(): void {
      if (start === null) return;
      const models: Object3D[] = [...pending];
      const submit = start;
      pending.clear();
      start = null;
      batch = null;
      submit(prepare(models));
    },
  };
}
