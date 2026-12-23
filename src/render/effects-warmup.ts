import type { Mesh, Scene } from 'three';
import { awaitsDecalDraw } from './ground-decal.ts';
import { neverCulled, rekey, showKeepers } from './effect-shapes.ts';
import { lightCensus } from './light-census.ts';

export const WARMUP = {
  warmFrames: 3,
  warmDepth: -30,
  lightCheckSeconds: 0.5,
  warmScale: 0.001,
} as const;

export interface KeeperWarmup {
  join(late: readonly Mesh[]): void;
  update(dt: number): void;
  show(): () => void;
}

export function createKeeperWarmup(scene: Scene, first: readonly Mesh[]): KeeperWarmup {
  const keepers: Mesh[] = [];
  let warmFrames: number = WARMUP.warmFrames;
  let warming: readonly Mesh[] = keepers;
  const join = (late: readonly Mesh[]): void => {
    for (const keeper of late) {
      keeper.position.set(0, WARMUP.warmDepth, 0);
      keeper.scale.setScalar(WARMUP.warmScale);
      neverCulled(keeper);
      scene.add(keeper);
      keepers.push(keeper);
    }
    warmFrames = WARMUP.warmFrames;
    warming = keepers;
  };
  join(first);
  let lit: string = lightCensus(scene);
  let sinceLightCheck: number = 0;
  const followLights = (dt: number): void => {
    sinceLightCheck += dt;
    if (sinceLightCheck < WARMUP.lightCheckSeconds) return;
    sinceLightCheck = 0;
    const now: string = lightCensus(scene);
    if (now === lit) return;
    lit = now;
    warmFrames = WARMUP.warmFrames;
    warming = keepers;
    for (const keeper of keepers) {
      rekey(keeper);
      keeper.visible = true;
    }
  };
  return {
    join,
    update(dt: number): void {
      followLights(dt);
      if (warmFrames > 0) warmFrames -= 1;
      if (warmFrames === 0 && warming.length > 0) {
        for (const keeper of warming) if (!awaitsDecalDraw(keeper)) keeper.visible = false;
        warming = warming.filter((keeper: Mesh): boolean => awaitsDecalDraw(keeper));
      }
    },
    show(): () => void {
      lit = lightCensus(scene);
      return showKeepers(keepers);
    },
  };
}
