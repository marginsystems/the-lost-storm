import type { Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content } from '../sim/content/types.ts';
import type { World } from '../sim/world/types.ts';
import { warnInConsole } from './backend/console-log.ts';
import { createBrowserTimers } from './browser-timers.ts';
import type { HeroDrops, OnTitle } from './hero-drops.ts';
import { createHeroDrops } from './hero-drops.ts';
import type { Hud } from './hud/hud-api.ts';
import type { Actors } from './render/actors.ts';
import type { CharacterLibrary, Dresser } from './render/character-library.ts';
import { loadDroppedWear, loadRemainingCharacters } from './render/character-loader.ts';
import type { Pictures } from './render/item-pictures-start.ts';
import type { KeepLoadingDeps } from './render/keep-loading.ts';
import type { LootView } from './render/loot-view.ts';
import type { FramePacer, TurnGate } from './render/paced-work.ts';
import { browserPacer, gpuPaced, heldWhile } from './render/paced-work.ts';
import type { Stage } from './render/stage.ts';
import { primePaced, WARM_UP, waitWithin, warmOnTitle } from './render/warm-up.ts';
import { whenIdle } from './when-idle.ts';

export interface TitleWorkDeps {
  readonly world: World;
  readonly content: Content;
  readonly loader: GLTFLoader;
  readonly dresser: Dresser;
  readonly library: CharacterLibrary;
  readonly gate: TurnGate;
  readonly rig: () => string;
  readonly stage: Stage;
  readonly actors: Pick<Actors, 'refreshWear'>;
  readonly loot: Pick<LootView, 'standIns' | 'dropStandIns'>;
  readonly pictures: Pick<Pictures, 'learnDrops'>;
  readonly hud: Pick<Hud, 'warm'>;
  readonly steered: () => boolean;
}

export interface TitleWork {
  readonly compile: () => Promise<void>;
  readonly prime: (onTitle: OnTitle) => Promise<void>;
  readonly draw: () => void;
  readonly loadRest: (onTitle: OnTitle) => Promise<void>;
  readonly followHero: (onTitle: OnTitle) => Promise<void>;
  readonly warmHud: () => void;
}

export interface TitleWarm {
  readonly behind: (booted: Promise<void>) => Promise<void>;
  readonly rest: () => Promise<void>;
  readonly followHero: () => Promise<void>;
}

export function titleWork(deps: TitleWorkDeps): TitleWork {
  const { world, stage, loot } = deps;
  const retries: KeepLoadingDeps = { timers: createBrowserTimers(), warn: warnInConsole };
  const calm = (): FramePacer => heldWhile(gpuPaced(browserPacer(), stage.gpu), deps.steered);
  const heroDrops: HeroDrops = createHeroDrops({
    rig: deps.rig,
    load: async (rig: string): Promise<void> => {
      await calm().next();
      await loadDroppedWear(deps.loader, deps.content, deps.dresser, deps.library, rig, retries, deps.gate);
    },
    ready: async (rig: string, onTitle: OnTitle): Promise<void> => {
      const pacer: FramePacer = calm();
      const drops: readonly Object3D[] = await loot.dropStandIns(world, rig, pacer);
      if (onTitle()) await warmOnTitle(stage, stage.scene, stage.camera, [...loot.standIns(world), ...drops], pacer, onTitle);
      await deps.pictures.learnDrops(pacer);
    },
  });
  return {
    compile: (): Promise<void> => waitWithin(stage.compileFrame(), createBrowserTimers(), WARM_UP.compileWaitMs),
    prime: (onTitle: OnTitle): Promise<void> => primePaced(stage, browserPacer(), onTitle),
    draw: (): void => stage.render(),
    loadRest: async (onTitle: OnTitle): Promise<void> => {
      const pacer: FramePacer = calm();
      await pacer.next();
      await loadRemainingCharacters(deps.loader, deps.content, deps.dresser, deps.library, retries, deps.gate);
      await pacer.next();
      deps.actors.refreshWear(world);
      await heroDrops.begin(onTitle);
    },
    followHero: (onTitle: OnTitle): Promise<void> => heroDrops.follow(onTitle),
    warmHud: (): void => deps.hud.warm(),
  };
}

export function createTitleWarm(work: TitleWork, onTitle: OnTitle): TitleWarm {
  return {
    behind: async (booted: Promise<void>): Promise<void> => {
      await booted;
      if (onTitle()) await work.compile();
      if (onTitle()) await work.prime(onTitle);
      if (onTitle()) work.draw();
    },
    rest: async (): Promise<void> => {
      await work.loadRest(onTitle);
      if (onTitle()) work.warmHud();
    },
    followHero: (): Promise<void> => work.followHero(onTitle),
  };
}

export function onceQuiet(work: () => void, afterMs: number): void {
  window.setTimeout((): void => whenIdle(work), afterMs);
}
