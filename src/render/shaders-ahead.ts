import type { Camera, Group, Light, Object3D, Scene } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { SettingsStore } from '../settings/store.ts';
import type { LootView } from './loot-view.ts';
import { lightsOfNextArea, shownLights } from './next-lights.ts';
import { safeToRebuild } from './next-look-objects.ts';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler, UploadPace } from './warm-up.ts';
import { compileAhead, drawablesOf, drawAhead, lightingOf } from './warm-up.ts';
import { zoneLamps } from './zone-light-slots.ts';
import type { RaisedView, ZoneView } from './zone-view-types.ts';

export interface AheadStage extends ShaderCompiler {
  readonly scene: Scene;
  readonly camera: Camera;
}

export type RaisedArea = Pick<RaisedView, 'group' | 'zone'>;

export interface AheadDeps {
  readonly stage: AheadStage;
  readonly zones: { readonly view: Pick<ZoneView, 'group'>; readonly raiseNext: (held: () => boolean) => Promise<RaisedArea | null> };
  readonly standIns: (zone: ZoneDef, pacer: FramePacer) => Promise<readonly Object3D[]>;
  readonly loot: Pick<LootView, 'aheadStandIns'>;
  readonly settings: Pick<SettingsStore, 'preset'>;
}

export interface AheadPace {
  readonly build: FramePacer;
  readonly draw: FramePacer;
  readonly links: number;
  readonly uploads?: UploadPace;
  readonly deferToZoneWarm?: boolean;
}

export interface ShadersAhead {
  readonly nextArea: (pace: AheadPace, held: () => boolean) => Promise<ZoneDef | null>;
  readonly standIns: (zone: ZoneDef, pace: AheadPace) => Promise<void>;
  readonly carried: (pace: AheadPace) => Promise<void>;
  readonly drops: (pace: AheadPace) => Promise<void>;
  readonly drawn: () => Promise<void>;
  readonly whole: () => boolean;
}

export function carriedOver(scene: Scene, area: Object3D): readonly Object3D[] {
  return safeToRebuild(scene, drawablesOf(scene.children.filter((child: Object3D): boolean => child !== area)), false);
}

export function createShadersAhead({ stage, zones, standIns, loot, settings }: AheadDeps): ShadersAhead {
  const raisedFrom: WeakSet<Group> = new WeakSet<Group>();
  let drawing: Promise<void> = Promise.resolve();
  let whole: boolean = true;
  const warned = async (work: Promise<void>, what: string): Promise<void> => {
    try {
      await work;
    } catch (error: unknown) {
      whole = false;
      warnInConsole(`${what} the next area ahead failed: ${String(error)}`);
    }
  };
  const lightsFrom = (area: Group): readonly Light[] => lightsOfNextArea(stage.scene, area, zoneLamps(settings.preset().lights));
  const drawLater = (area: Group, objects: readonly Object3D[], pace: AheadPace): void => {
    if (!raisedFrom.has(area) || objects.length === 0) return;
    const live = (): boolean => zones.view.group === area;
    const draw = (): Promise<void> => (live() ? warned(drawAhead(stage, stage.scene, lightsFrom(area), objects, stage.camera, pace.draw, live, pace.uploads), 'Drawing') : Promise.resolve());
    drawing = drawing.then(draw);
  };
  const build = async (pace: AheadPace, wanted: (area: Group, lights: readonly Light[]) => readonly Object3D[]): Promise<void> => {
    const area: Group = zones.view.group;
    const lights: readonly Light[] = lightsFrom(area);
    const objects: readonly Object3D[] = wanted(area, lights).filter((object: Object3D): boolean => object.layers.test(stage.camera.layers));
    await warned(compileAhead(stage, stage.scene, lights, objects, stage.camera, pace.build, (): boolean => zones.view.group === area, pace.links), 'Building');
    if (pace.deferToZoneWarm !== true) drawLater(area, objects, pace);
  };
  return {
    async nextArea(pace: AheadPace, held: () => boolean): Promise<ZoneDef | null> {
      const area: Group = zones.view.group;
      whole = true;
      const raised: RaisedArea | null = await zones.raiseNext(held);
      if (raised === null || zones.view.group !== area) return null;
      raisedFrom.add(area);
      await build(pace, (): readonly Object3D[] => drawablesOf([raised.group]));
      return raised.zone;
    },
    async standIns(zone: ZoneDef, pace: AheadPace): Promise<void> {
      const found: readonly Object3D[] = await standIns(zone, pace.build);
      await build(pace, (): readonly Object3D[] => drawablesOf(found));
    },
    carried: (pace: AheadPace): Promise<void> =>
      build(pace, (area: Group, lights: readonly Light[]): readonly Object3D[] => (lightingOf(stage.scene, shownLights(stage.scene)) === lightingOf(stage.scene, lights) ? [] : carriedOver(stage.scene, area))),
    drops: (pace: AheadPace): Promise<void> => build(pace, (): readonly Object3D[] => drawablesOf(loot.aheadStandIns())),
    drawn: (): Promise<void> => drawing,
    whole: (): boolean => whole,
  };
}
