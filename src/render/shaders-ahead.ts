import type { Camera, Group, Light, Material, Object3D, Scene } from 'three';
import { MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial, MeshToonMaterial, ShadowMaterial } from 'three';
import { warnInConsole } from '../backend/console-log.ts';
import type { SettingsStore } from '../settings/store.ts';
import type { LootView } from './loot-view.ts';
import { lightsOfNextArea, shownLights } from './next-lights.ts';
import type { FramePacer } from './paced-work.ts';
import { isMesh } from './rest-looks.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { compileAhead, drawablesOf, lightingOf } from './warm-up.ts';
import { zoneLamps } from './zone-light-slots.ts';
import type { ZoneView } from './zone-view-types.ts';

export interface AheadStage extends ShaderCompiler {
  readonly scene: Scene;
  readonly camera: Camera;
}

export interface AheadDeps {
  readonly stage: AheadStage;
  readonly zones: { readonly view: Pick<ZoneView, 'group'> };
  readonly loot: Pick<LootView, 'aheadStandIns'>;
  readonly settings: Pick<SettingsStore, 'preset'>;
}

export interface ShadersAhead {
  readonly carried: (pacer: FramePacer) => Promise<void>;
  readonly drops: (pacer: FramePacer) => Promise<void>;
}

function lit(material: Material): boolean {
  return (
    material instanceof MeshStandardMaterial ||
    material instanceof MeshLambertMaterial ||
    material instanceof MeshPhongMaterial ||
    material instanceof MeshToonMaterial ||
    material instanceof ShadowMaterial ||
    Reflect.get(material, 'lights') === true
  );
}

function allLit(object: Object3D): boolean {
  if (!isMesh(object)) return false;
  const held: Material | Material[] = object.material;
  return (Array.isArray(held) ? held : [held]).every(lit);
}

export function carriedOver(scene: Object3D, area: Object3D): Object3D[] {
  return drawablesOf(scene.children.filter((child: Object3D): boolean => child !== area)).filter(allLit);
}

export function createShadersAhead({ stage, zones, loot, settings }: AheadDeps): ShadersAhead {
  const build = async (pacer: FramePacer, wanted: (area: Group, lights: readonly Light[]) => readonly Object3D[]): Promise<void> => {
    const area: Group = zones.view.group;
    const lights: readonly Light[] = lightsOfNextArea(stage.scene, area, zoneLamps(settings.preset().lights));
    try {
      await compileAhead(stage, stage.scene, lights, wanted(area, lights), stage.camera, pacer, (): boolean => zones.view.group === area);
    } catch (error: unknown) {
      warnInConsole(`Building the next area's shaders ahead failed: ${String(error)}`);
    }
  };
  return {
    carried: (pacer: FramePacer): Promise<void> =>
      build(pacer, (area: Group, lights: readonly Light[]): readonly Object3D[] => (lightingOf(stage.scene, shownLights(stage.scene)) === lightingOf(stage.scene, lights) ? [] : carriedOver(stage.scene, area))),
    drops: (pacer: FramePacer): Promise<void> => build(pacer, (): readonly Object3D[] => drawablesOf(loot.aheadStandIns())),
  };
}
