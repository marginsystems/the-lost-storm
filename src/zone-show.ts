import type { ZoneDef } from '../sim/content/types.ts';
import type { World } from '../sim/world/types.ts';
import type { Timers } from './backend/backend.ts';
import { createBrowserTimers } from './browser-timers.ts';
import type { LoadProgress, Report, ZonePart } from './cover/load-progress.ts';
import type { Actors } from './render/actors.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import type { LootView } from './render/loot-view.ts';
import type { MomentEffects } from './render/moment-effects.ts';
import type { FrameBudget, FramePacer, GpuPacer } from './render/paced-work.ts';
import { PACED_WORK, browserPacer, gpuPaced, heldWhile, warmupPacer } from './render/paced-work.ts';
import type { Rainfall } from './render/rainfall.ts';
import type { Stage } from './render/stage.ts';
import { standLift } from './render/terrain-lift.ts';
import type { WarmTally } from './render/warm-up.ts';
import { primePaced, WARM_UP, waitWithin, warmUpWithin } from './render/warm-up.ts';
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

export type ZoneWarm = (waitMs: number, paused?: () => boolean, tally?: WarmTally) => Promise<void>;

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
  readonly progress?: LoadProgress<ZonePart>;
}

export async function compilePasses(stage: Pick<Stage, 'compileFrame'>, timers: Timers): Promise<void> {
  const compiling = async (): Promise<void> => {
    await stage.compileFrame();
  };
  await waitWithin(compiling(), timers, WARM_UP.compileWaitMs);
}

export function createZoneWarm(deps: ZoneWarmDeps): ZoneWarm {
  const { world, zones, stage, actors, loot, rain } = deps;
  return async (waitMs: number, inView?: () => boolean, tally?: WarmTally): Promise<void> => {
    const covered: boolean = inView === undefined;
    const paused: () => boolean = inView ?? ((): boolean => false);
    const pacer: FramePacer = browserPacer();
    const warming: GpuPacer = warmupPacer(pacer, stage.gpu, paused, covered ? PACED_WORK.coveredBudgetMs : PACED_WORK.warmBudgetMs);
    const budget: FrameBudget = (): number => (covered && warming.caughtUp() ? PACED_WORK.frameBudgetMs : 0);
    const late: FramePacer = gpuPaced(heldWhile(pacer, paused), stage.gpu);
    const echoes = await actors.prepareZone(world);
    const passes: Promise<void> = covered ? compilePasses(stage, createBrowserTimers()) : Promise.resolve();
    await warmUpWithin(stage, stage.scene, stage.camera, [...echoes, ...actors.standIns(world.zone), ...loot.standIns(world), ...rain.standIns()], createBrowserTimers(), waitMs, zones.settled(), warming, late, budget, tally);
    await passes;
    const primeUntil: number = pacer.now() + WARM_UP.compileWaitMs;
    if (covered) await primePaced(stage, warming, (): boolean => pacer.now() < primeUntil, budget);
  };
}

const GROUND_STEPS: number = 2;

function countGround(report: Report | undefined): () => void {
  let done: number = 0;
  return (): void => {
    done += 1;
    report?.(done, GROUND_STEPS);
  };
}

export function createZoneShow(deps: ZoneShowDeps): () => Promise<BuiltZone> {
  const { world, zones, stage, camera, actors, effects } = deps;
  return async (): Promise<BuiltZone> => {
    zones.clear();
    deps.cleared();
    const raised: () => void = countGround(deps.progress?.reporter('ground'));
    const characters: Promise<unknown> = deps.characters();
    const bodies: Promise<void> = Promise.all([actors.raise(world), characters]).then(raised);
    const ready: Promise<void> = waitWithin(bodies, deps.timers, WARM_UP.bodiesWaitMs);
    await zones.raise();
    raised();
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
      await deps.warm(deps.waitMs(), undefined, deps.progress?.reporter('world'));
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
