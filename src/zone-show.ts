import type { ZoneDef } from '../sim/content/types.ts';
import type { World } from '../sim/world/types.ts';
import type { Timers } from './backend/backend.ts';
import { createBrowserTimers } from './browser-timers.ts';
import type { Actors } from './render/actors.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import type { LootView } from './render/loot-view.ts';
import type { MomentEffects } from './render/moment-effects.ts';
import type { FrameBudget, FramePacer, GpuPacer } from './render/paced-work.ts';
import { PACED_WORK, browserPacer, gpuPaced, heldWhile, warmupPacer } from './render/paced-work.ts';
import type { Rainfall } from './render/rainfall.ts';
import type { Stage } from './render/stage.ts';
import { standLift } from './render/terrain-lift.ts';
import { WARM_UP, waitWithin, warmUpWithin } from './render/warm-up.ts';
import type { GraphicsPreset } from './settings/settings.ts';
import type { BuiltZone } from './transition.ts';
import type { ZoneStage } from './zone-stage.ts';

export interface ZoneWarmDeps {
  readonly world: World;
  readonly zones: ZoneStage;
  readonly stage: Stage;
  readonly actors: Pick<Actors, 'standIns' | 'prepareZone'>;
  readonly loot: Pick<LootView, 'standIns'>;
  readonly rain: Pick<Rainfall, 'standIns'>;
}

export type ZoneWarm = (waitMs: number, paused?: () => boolean) => Promise<void>;

export interface ZoneShowDeps {
  readonly timers: Timers;
  readonly world: World;
  readonly zones: ZoneStage;
  readonly stage: Pick<Stage, 'setAmbience' | 'setOpeningEdgeAntialias' | 'setHeroLight' | 'follow' | 'render'>;
  readonly camera: Pick<IsoCamera, 'snap'>;
  readonly actors: Pick<Actors, 'raise'>;
  readonly effects: Pick<MomentEffects, 'setTorches' | 'showWarm' | 'warmMoments' | 'showKeepers'>;
  readonly warm: ZoneWarm;
  readonly characters: () => Promise<unknown>;
  readonly weather: (zone: ZoneDef) => void;
  readonly graphics: () => GraphicsPreset;
  readonly waitMs: () => number;
  readonly clearOut: () => Promise<void>;
  readonly cleared: () => void;
  readonly arrived: () => void;
}

export function createZoneWarm(deps: ZoneWarmDeps): ZoneWarm {
  const { world, zones, stage, actors, loot, rain } = deps;
  return async (waitMs: number, inView?: () => boolean): Promise<void> => {
    const covered: boolean = inView === undefined;
    const paused: () => boolean = inView ?? ((): boolean => false);
    const pacer: FramePacer = browserPacer();
    const warming: GpuPacer = warmupPacer(pacer, stage.gpu, paused, covered ? PACED_WORK.coveredBudgetMs : PACED_WORK.warmBudgetMs);
    const budget: FrameBudget = (): number => (covered && warming.caughtUp() ? PACED_WORK.frameBudgetMs : 0);
    const late: FramePacer = gpuPaced(heldWhile(pacer, paused), stage.gpu);
    const echoes = await actors.prepareZone(world);
    return warmUpWithin(stage, stage.scene, stage.camera, [...echoes, ...actors.standIns(world.zone), ...loot.standIns(world), ...rain.standIns()], createBrowserTimers(), waitMs, zones.settled(), warming, late, budget);
  };
}

export function createZoneShow(deps: ZoneShowDeps): () => Promise<BuiltZone> {
  const { world, zones, stage, camera, actors, effects } = deps;
  return async (): Promise<BuiltZone> => {
    zones.clear();
    deps.cleared();
    const characters: Promise<unknown> = deps.characters();
    const ready: Promise<void> = waitWithin(Promise.all([actors.raise(world), characters]), deps.timers, WARM_UP.bodiesWaitMs);
    await zones.raise();
    stage.setAmbience(world.zone.ambience);
    stage.setOpeningEdgeAntialias(0);
    stage.setHeroLight(world.zone.heroLight);
    deps.weather(world.zone);
    zones.view.setGraphics(deps.graphics());
    effects.setTorches(zones.relit() ?? zones.view.flames);
    await ready;
    if (world.zone.moments !== null) await waitWithin(effects.warmMoments(), deps.timers, WARM_UP.bodiesWaitMs);
    const { x, z } = world.player.pos;
    const lift: number = standLift(world.zone, world.content.props, x, z);
    camera.snap(x, z, lift);
    stage.follow(x, z, world.zone.floorHeight + lift, 0);
    const hideWarm: () => void = world.zone.moments === null ? effects.showKeepers() : effects.showWarm(x, z);
    try {
      await deps.warm(deps.waitMs());
      await deps.clearOut();
      zones.prepareNear();
      deps.arrived();
      stage.render();
    } finally {
      hideWarm();
    }
    return { ready };
  };
}
