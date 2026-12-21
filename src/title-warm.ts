import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content } from '../sim/content/types.ts';
import type { World } from '../sim/world/types.ts';
import { warnInConsole } from './backend/console-log.ts';
import { createBrowserTimers } from './browser-timers.ts';
import type { Hud } from './hud/hud-api.ts';
import type { Actors } from './render/actors.ts';
import type { CharacterLibrary, Dresser } from './render/character-library.ts';
import { loadRemainingCharacters } from './render/character-loader.ts';
import type { Pictures } from './render/item-pictures-start.ts';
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
  readonly stage: Stage;
  readonly actors: Pick<Actors, 'refreshWear'>;
  readonly loot: Pick<LootView, 'standIns' | 'dropStandIns'>;
  readonly pictures: Pick<Pictures, 'learnDrops'>;
  readonly hud: Pick<Hud, 'warm'>;
  readonly steered: () => boolean;
}

export interface TitleWork {
  readonly compile: () => Promise<void>;
  readonly prime: (onTitle: () => boolean) => Promise<void>;
  readonly draw: () => void;
  readonly loadRest: (onTitle: () => boolean) => Promise<void>;
  readonly warmHud: () => void;
}

export interface TitleWarm {
  readonly behind: (booted: Promise<void>) => Promise<void>;
  readonly rest: () => Promise<void>;
}

export function titleWork(deps: TitleWorkDeps): TitleWork {
  const { world, stage, loot } = deps;
  return {
    compile: (): Promise<void> => waitWithin(stage.compileFrame(), createBrowserTimers(), WARM_UP.compileWaitMs),
    prime: (onTitle: () => boolean): Promise<void> => primePaced(stage, browserPacer(), onTitle),
    draw: (): void => stage.render(),
    loadRest: async (onTitle: () => boolean): Promise<void> => {
      const pacer: FramePacer = heldWhile(gpuPaced(browserPacer(), stage.gpu), deps.steered);
      await pacer.next();
      await loadRemainingCharacters(deps.loader, deps.content, deps.dresser, deps.library, { timers: createBrowserTimers(), warn: warnInConsole }, deps.gate);
      await pacer.next();
      deps.actors.refreshWear(world);
      const drops = await loot.dropStandIns(world, pacer);
      if (onTitle()) await warmOnTitle(stage, stage.scene, stage.camera, [...loot.standIns(world), ...drops], pacer, onTitle);
      await deps.pictures.learnDrops(pacer);
    },
    warmHud: (): void => deps.hud.warm(),
  };
}

export function createTitleWarm(work: TitleWork, onTitle: () => boolean): TitleWarm {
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
  };
}

export function onceQuiet(work: () => void, afterMs: number): void {
  window.setTimeout((): void => whenIdle(work), afterMs);
}
