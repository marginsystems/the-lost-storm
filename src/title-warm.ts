import type { Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ZoneDef } from '../sim/content/types.ts';
import { zoneCharacterNeeds } from '../sim/wear.ts';
import type { Equipment, PlayerState, World, WorldEvent } from '../sim/world/types.ts';
import type { AreaPrep } from './area-prep.ts';
import { createAreaPrep } from './area-prep.ts';
import { followAreas } from './areas-ahead.ts';
import { warnInConsole } from './backend/console-log.ts';
import { createBrowserTimers } from './browser-timers.ts';
import { createStillWatch, fighting, standingStill } from './hud/calm.ts';
import type { HeroDrops, OnTitle } from './hero-drops.ts';
import { createHeroDrops } from './hero-drops.ts';
import type { Hud } from './hud/hud-api.ts';
import { createMistCrossing, CROSSING, mayDrawAhead, mistUnlocked, openMistWay, type MistCrossing } from './mist-crossing.ts';
import { appleTouchDevice } from './mobile/apple-touch.ts';
import type { Quality, QualityTier } from './mobile/quality.ts';
import type { Actors } from './render/actors.ts';
import { bagFittings, createGearAhead, type GearAhead } from './render/gear-ahead.ts';
import { gearCompiler } from './render/gear-ready.ts';
import type { CharacterLibrary, Dresser } from './render/character-library.ts';
import { loadDroppedWear, loadNeedsAhead, loadRemainingCharacters } from './render/character-loader.ts';
import type { MomentEffects } from './render/moment-effects.ts';
import type { Pictures } from './render/item-pictures-start.ts';
import type { KeepLoadingDeps } from './render/keep-loading.ts';
import type { LootView } from './render/loot-view.ts';
import type { CoverPace, FramePacer, GpuWork, TurnGate, WarmPace } from './render/paced-work.ts';
import { browserPacer, coverPace, idleGpuPacer, rested } from './render/paced-work.ts';
import type { ShaderReport } from './render/shader-share.ts';
import { lastShaders } from './render/shader-share.ts';
import type { AheadPace, ShadersAhead } from './render/shaders-ahead.ts';
import { createShadersAhead } from './render/shaders-ahead.ts';
import type { Stage } from './render/stage.ts';
import { primePaced, primeUnderCover, WARM_UP, warmOnTitle } from './render/warm-up.ts';
import type { SettingsStore } from './settings/store.ts';
import { whenIdle } from './when-idle.ts';
import { compilePasses } from './zone-show.ts';
import { nextAreaOf } from './render/zone-assets.ts';
import type { ZoneStage } from './zone-stage.ts';

export interface TitleWorkDeps {
  readonly world: World;
  readonly content: Content;
  readonly loader: GLTFLoader;
  readonly dresser: Dresser;
  readonly library: CharacterLibrary;
  readonly gate: TurnGate;
  readonly rig: () => string;
  readonly stage: Stage;
  readonly actors: Pick<Actors, 'raiseAhead' | 'refreshWear' | 'fitGear'>;
  readonly effects: Pick<MomentEffects, 'momentsAhead'>;
  readonly loot: Pick<LootView, 'standIns' | 'dropStandIns' | 'aheadStandIns'>;
  readonly zones: Pick<ZoneStage, 'markersAhead' | 'nextFiles' | 'raiseNext' | 'view'>;
  readonly settings: Pick<SettingsStore, 'preset'>;
  readonly pictures: Pick<Pictures, 'learnDrops'>;
  readonly hud: Pick<Hud, 'warm'>;
  readonly steered: () => boolean;
  readonly inWorld: () => boolean;
  readonly quality: Pick<Quality, 'tier'>;
}

export interface TitleWork {
  readonly steered: () => boolean;
  readonly compile: () => Promise<void>;
  readonly prime: (onTitle: OnTitle) => Promise<void>;
  readonly primeCovered: () => Promise<void>;
  readonly counted: (work: () => Promise<void>, report: ShaderReport) => Promise<void>;
  readonly draw: () => void;
  readonly loadRest: (onTitle: OnTitle) => Promise<void>;
  readonly followHero: (onTitle: OnTitle) => Promise<void>;
  readonly crossMist: () => Promise<void>;
  readonly warmHud: () => void;
}

export type BootWarm = (pace: WarmPace) => Promise<void>;

export interface TitleWarm {
  readonly behind: (boot: BootWarm) => Promise<void>;
  readonly arrive: (report?: ShaderReport) => Promise<void>;
  readonly rest: () => Promise<void>;
  readonly followHero: () => Promise<void>;
  readonly crossMist: () => Promise<void>;
}

export function mobileMistPace(world: World, frames: FramePacer, gpu: GpuWork, held: () => boolean): AheadPace {
  const inMist = (): boolean => world.zone.kind === 'void';
  const paused = (): boolean => inMist() && (world.wake !== null || held());
  const yielding = (): boolean => inMist() && !standingStill(world);
  const { pacer }: CoverPace = coverPace(frames, gpu, (): boolean => false, paused, yielding);
  return { deferToZoneWarm: appleTouchDevice(), build: pacer, draw: rested(pacer, CROSSING.restMs, inMist), links: WARM_UP.linksInView, uploads: { pacer, bytesPerFrame: CROSSING.textureBytesPerFrame } };
}

export function followMistExit(world: World, quality: Pick<Quality, 'tier'>, inWorld: () => boolean, cross: MistCrossing): (events: readonly WorldEvent[]) => void {
  const apple: boolean = appleTouchDevice();
  return (events: readonly WorldEvent[]): void => {
    if (!apple || !inWorld() || quality.tier.backgroundInPlay || !mistUnlocked(world, events)) return;
    void cross().catch((error: unknown): void => warnInConsole(`Preparing the area past the mist failed: ${String(error)}`));
  };
}

export function titleWork(deps: TitleWorkDeps): TitleWork {
  const { world, stage, loot, zones, settings } = deps;
  const standIns = async (zone: ZoneDef, pacer: FramePacer): Promise<readonly Object3D[]> => {
    const found: readonly (readonly Object3D[])[] = await Promise.all([zones.markersAhead(zone), deps.effects.momentsAhead(zone), deps.actors.raiseAhead(world, zone, pacer)]);
    return found.flat();
  };
  const ahead: ShadersAhead = createShadersAhead({ stage, zones, standIns, loot, settings });
  const retries: KeepLoadingDeps = { timers: createBrowserTimers(), warn: warnInConsole };
  const calm = (): FramePacer => idleGpuPacer(browserPacer(), stage.gpu, deps.steered);
  const inMist = (): boolean => world.zone.kind === 'void';
  const apple: boolean = appleTouchDevice();
  const pastMist = (): ZoneDef | null => inMist() && (!apple || (deps.inWorld() && openMistWay(world))) ? nextAreaOf(world) : null;
  const stoodStill: (ms: number) => boolean = createStillWatch((): boolean => standingStill(world), (): number => performance.now());
  const held = (): boolean => deps.steered() || fighting(world) || (apple && inMist() && !deps.inWorld());
  const paceOf = (onTitle: OnTitle): AheadPace => {
    const { drawsAheadWalking }: QualityTier = deps.quality.tier;
    const walks = (): boolean => drawsAheadWalking && inMist() && !onTitle();
    if (walks()) return mobileMistPace(world, browserPacer(), stage.gpu, held);
    const deferDraw = (): boolean => deps.steered() || !mayDrawAhead({ onTitle: onTitle(), inMist: inMist(), waking: world.wake !== null, drawsAheadWalking, stoodStill });
    return {
      build: idleGpuPacer(browserPacer(), stage.gpu, held),
      draw: rested(idleGpuPacer(browserPacer(), stage.gpu, deferDraw), CROSSING.restMs, walks),
      links: inMist() ? WARM_UP.linksAhead : WARM_UP.linksInView,
    };
  };
  const prepareNext: AreaPrep = createAreaPrep({ ahead, files: zones.nextFiles, here: (): ZoneDef => world.zone, view: (): object => zones.view, held, warn: warnInConsole });
  const bodiesOf = (zone: ZoneDef): Promise<void> => {
    if (apple && pastMist() !== zone) return Promise.resolve();
    const { equipped, hero, appearance }: PlayerState = world.player;
    return loadNeedsAhead(deps.loader, deps.content, deps.dresser, deps.library, zoneCharacterNeeds(deps.content, zone, equipped, hero, null, appearance), deps.gate);
  };
  const crossMist: MistCrossing = createMistCrossing({
    calm: (): Promise<void> => idleGpuPacer(browserPacer(), stage.gpu, (): boolean => deps.steered() || (apple && deps.inWorld() && inMist() && world.wake !== null)).next(),
    ahead: pastMist,
    prepare: (zone: ZoneDef): Promise<boolean> => prepareNext(paceOf((): boolean => false), (): Promise<void> => bodiesOf(zone)),
    pause: (ms: number): Promise<void> => new Promise<void>((resolve: () => void): void => void createBrowserTimers().after(ms, resolve)),
    warn: warnInConsole,
  });
  const heroDrops: HeroDrops = createHeroDrops({
    rig: deps.rig,
    load: async (rig: string): Promise<void> => {
      await calm().next();
      await loadDroppedWear(deps.loader, deps.content, deps.dresser, deps.library, rig, retries, deps.gate);
    },
    ready: async (rig: string, onTitle: OnTitle): Promise<void> => {
      const pacer: FramePacer = calm();
      const drops: readonly Object3D[] = await loot.dropStandIns(world, rig, pacer);
      const titled: boolean = onTitle();
      if (titled) await warmOnTitle(stage, stage.scene, stage.camera, [...loot.standIns(world), ...drops], pacer, onTitle);
      const pace: AheadPace = paceOf(onTitle);
      await ahead.carried(pace);
      if (drops.length === 0 || !titled || !onTitle()) await ahead.drops(pace);
      await deps.pictures.learnDrops(pacer);
    },
  });
  const bagAhead = (onTitle: OnTitle): GearAhead =>
    createGearAhead({
      wanted: (): readonly Equipment[] => (deps.quality.tier.releaseOtherZones ? [] : bagFittings(world)),
      place: (): string => world.zone.id,
      fit: (equipped: Equipment, pace: AheadPace): Promise<boolean> => deps.actors.fitGear(equipped, gearCompiler(stage, stage.camera, stage.scene, pace)),
      pace: (): AheadPace => paceOf(onTitle),
      timers: createBrowserTimers(),
      warn: warnInConsole,
    });
  let bag: GearAhead | null = null;
  const followBag = (onTitle: OnTitle): void => {
    bag ??= bagAhead(onTitle);
    bag.follow();
  };
  return {
    steered: deps.steered,
    compile: (): Promise<void> => compilePasses(stage, createBrowserTimers()),
    prime: (onTitle: OnTitle): Promise<void> => {
      const { pacer, budget }: CoverPace = coverPace(browserPacer(), stage.gpu, (): boolean => false, deps.steered);
      return primePaced(stage, pacer, onTitle, budget);
    },
    primeCovered: (): Promise<void> => primeUnderCover(stage, coverPace(browserPacer(), stage.gpu, (): boolean => true)),
    counted: (last: () => Promise<void>, report: ShaderReport): Promise<void> => lastShaders(last, stage.shadersLeft, report, browserPacer()),
    draw: (): void => stage.render(),
    loadRest: async (onTitle: OnTitle): Promise<void> => {
      const pacer: FramePacer = calm();
      await pacer.next();
      const pace: AheadPace = paceOf(onTitle);
      const area: Promise<ZoneDef | null> = ahead.nextArea(pace, held);
      await loadRemainingCharacters(deps.loader, deps.content, deps.dresser, deps.library, retries, deps.gate);
      await pacer.next();
      deps.actors.refreshWear(world);
      const standInsOf = (zone: ZoneDef | null): Promise<void> => (zone === null ? Promise.resolve() : ahead.standIns(zone, pace));
      await Promise.all([area.then(standInsOf), heroDrops.begin(onTitle)]);
      await ahead.drawn();
      followBag(onTitle);
      followAreas({ here: (): ZoneDef => world.zone, next: (): ZoneDef | null => nextAreaOf(world), prepare: async (): Promise<void> => void (await prepareNext(paceOf(onTitle))), timers: createBrowserTimers(), warn: warnInConsole });
    },
    followHero: (onTitle: OnTitle): Promise<void> => {
      if (bag !== null) followBag(onTitle);
      return heroDrops.follow(onTitle);
    },
    crossMist,
    warmHud: (): void => deps.hud.warm(),
  };
}

export function createTitleWarm(work: TitleWork, onTitle: OnTitle): TitleWarm {
  let hurried: boolean = false;
  let booted: Promise<void> = Promise.resolve();
  let passes: Promise<void> | null = null;
  const compile = (): Promise<void> => {
    passes ??= work.compile();
    return passes;
  };
  return {
    behind: async (boot: BootWarm): Promise<void> => {
      booted = boot({ hurried: (): boolean => hurried, yielding: (): boolean => !hurried && work.steered() });
      await booted;
      if (onTitle()) await compile();
      if (onTitle()) await work.prime(onTitle);
      if (onTitle()) work.draw();
    },
    arrive: async (report: ShaderReport = (): void => undefined): Promise<void> => {
      hurried = true;
      const early: boolean = passes === null;
      const first: Promise<void> = compile();
      await booted;
      const last = async (): Promise<void> => {
        await first;
        if (early) await work.compile();
        await work.primeCovered();
      };
      await work.counted(last, report);
    },
    rest: async (): Promise<void> => {
      await work.loadRest(onTitle);
      if (onTitle()) work.warmHud();
    },
    followHero: (): Promise<void> => work.followHero(onTitle),
    crossMist: work.crossMist,
  };
}

export function onceQuiet(work: () => void, afterMs: number): void {
  window.setTimeout((): void => whenIdle(work), afterMs);
}
