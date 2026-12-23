import type { Object3D, SkinnedMesh } from 'three';
import type { RigChain, RigCloth, RigDynamics } from '../../sim/content/rig-types.ts';
import type { ActorPose, ActorView, SyncOptions } from './actor-pose.ts';
import { type BoneDynamics, createBoneDynamics } from './bone-dynamics.ts';
import type { RigInstance } from './character-loader.ts';
import { panelChains } from './cloth-panels.ts';
import { SHADOW_CASTER } from './shadow-caster.ts';
import { skinnedMeshes } from './wearables.ts';

export const HANGING_CLOTH = { liesStill: 6 } as const;

const DYNAMICS: WeakMap<RigCloth, RigDynamics> = new WeakMap<RigCloth, RigDynamics>();

function hungFrom(cloth: RigCloth, bones: readonly string[]): RigChain {
  return { ...cloth.hang, bones, hangs: true };
}

export function clothDynamics(cloth: RigCloth): RigDynamics {
  const known: RigDynamics | undefined = DYNAMICS.get(cloth);
  if (known !== undefined) return known;
  const made: RigDynamics = { chains: panelChains(cloth).map((bones: readonly string[]): RigChain => hungFrom(cloth, bones)), colliders: cloth.colliders, sharesRest: true };
  DYNAMICS.set(cloth, made);
  return made;
}

function shadowOf(model: Object3D): SkinnedMesh | null {
  return skinnedMeshes(model).find((mesh: SkinnedMesh): boolean => mesh.name === SHADOW_CASTER.mark) ?? null;
}

export interface HangingCloth {
  step(this: void, dt: number, deadTime: number, options: ClothOptions): void;
}

type ClothOptions = Pick<SyncOptions, 'seen' | 'floor' | 'reducePhysiqueMotion'>;

export function createHangingCloth({ def, model, root }: Pick<RigInstance, 'def' | 'model' | 'root'>): HangingCloth | null {
  if (def.cloth === undefined) return null;
  const swing: BoneDynamics | null = createBoneDynamics(model, clothDynamics(def.cloth), (): SkinnedMesh | null => shadowOf(model));
  if (swing === null) return null;
  swing.ready();
  return {
    step(dt: number, deadTime: number, options: ClothOptions): void {
      if (!options.seen || deadTime > HANGING_CLOTH.liesStill) return;
      swing.restore();
      swing.step(dt, options.reducePhysiqueMotion === true, Math.min(options.floor, root.position.y));
    },
  };
}

export function clothed(view: ActorView): ActorView {
  const cloth: HangingCloth | null = createHangingCloth(view.rig);
  if (cloth === null) return view;
  return {
    ...view,
    sync(dt: number, actor: ActorPose, options: SyncOptions): void {
      view.sync(dt, actor, options);
      cloth.step(dt, actor.deadTime, options);
    },
  };
}
