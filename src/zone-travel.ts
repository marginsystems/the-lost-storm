import type { Command, PlayerState, World, WorldEvent } from '../sim/world/types.ts';
import { noteInConsole, warnInConsole } from './backend/console-log.ts';
import { createBrowserTimers } from './browser-timers.ts';
import { clearOutOn } from './clear-out.ts';
import { element } from './dom-element.ts';
import type { GameAudio } from './game-audio.ts';
import type { GameServices } from './game-services.ts';
import { createPlayGraphics, type GraphicsChange } from './graphics-change.ts';
import { fighting } from './hud/calm.ts';
import type { PlayEvents } from './play-events.ts';
import type { PlayExtras } from './play-extras.ts';
import type { PlayHud } from './play-hud.ts';
import type { PlayScene } from './play-scene.ts';
import type { PlaySession } from './play-session.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import type { LootView } from './render/loot-view.ts';
import { browserPacer } from './render/paced-work.ts';
import type { Stage } from './render/stage.ts';
import type { ZoneView } from './render/zone-view.ts';
import type { SaveKeeper } from './save-keeper.ts';
import type { GraphicsPreset } from './settings/settings.ts';
import type { LoadProgress, Report, ZonePart } from './cover/load-progress.ts';
import { createLoadProgress, ZONE_LOAD } from './cover/load-progress.ts';
import type { TitleBoot } from './title-boot.ts';
import { markPlaying } from './title-screen.ts';
import { reloadLabel, unbuiltZoneLine } from './title-status.ts';
import type { BuiltZone, TransitionReport, Veil, ZoneTransition } from './transition.ts';
import { createZoneTransition, describeTransition } from './transition.ts';
import { createVeil } from './veil.ts';
import type { ZoneWarm } from './zone-show.ts';
import { createZoneShow, createZoneStandIns, createZoneWarm } from './zone-show.ts';
import type { ZoneStage } from './zone-stage.ts';

export interface ZoneTravelParts {
  readonly boot: TitleBoot;
  readonly services: GameServices;
  readonly sound: GameAudio;
  readonly session: PlaySession;
  readonly scene: PlayScene;
  readonly play: PlayHud;
  readonly extras: PlayExtras;
  readonly events: PlayEvents;
  readonly saves: SaveKeeper;
  readonly world: World;
  readonly stage: Stage;
  readonly camera: IsoCamera;
  readonly zones: ZoneStage;
  readonly loot: LootView;
  readonly queue: Command[];
  readonly loadWorn: (hero: PlayerState) => Promise<void>;
}

export type Company = Pick<ZoneTravelParts, 'loadWorn'> & { readonly world: Pick<World, 'heroes' | 'zone'> };

export interface ZoneTravel {
  readonly warmZone: ZoneWarm;
  readonly showZone: (events: readonly WorldEvent[], report?: Report) => Promise<BuiltZone>;
  readonly transition: ZoneTransition;
}

export async function loadCompany({ world, loadWorn }: Company): Promise<void> {
  const load = async (hero: PlayerState): Promise<void> => {
    try {
      await loadWorn(hero);
    } catch (error: unknown) {
      warnInConsole(`Loading hero ${hero.id} for ${world.zone.id} failed: ${String(error)}`);
    }
  };
  await Promise.all(world.heroes.map(load));
}

function raiseFor(parts: ZoneTravelParts, warm: ZoneWarm, progress: LoadProgress<ZonePart>, settleGraphics: () => void): () => Promise<BuiltZone> {
  const { boot, services, sound, scene, extras, world, stage, camera, zones } = parts;
  return createZoneShow({
    world,
    zones,
    stage,
    camera,
    actors: scene.actors,
    effects: scene.effects,
    warm,
    timers: createBrowserTimers(),
    characters: (): Promise<unknown> => loadCompany(parts),
    weather: scene.applyWeather,
    graphics: (): GraphicsPreset => services.gameSettings.preset(),
    waitMs: (): number => boot.mobile.quality.tier.zoneWaitMs,
    clearOut: (): Promise<void> => clearOutOn(boot.mobile.quality.tier, browserPacer()),
    cleared: (): void => {
      settleGraphics();
      extras.rivalPlay?.enter();
    },
    arrived: (): void => {
      sound.startZoneAmbience();
      extras.glitches.refresh();
      extras.opening.arrived();
    },
    progress,
  });
}

function showUnbuilt({ boot, session, play, world }: ZoneTravelParts, error: unknown): void {
  session.fail();
  markPlaying(document.body, false);
  boot.statusLine.show(unbuiltZoneLine(world.zone.name, error));
  boot.status.classList.remove('quiet');
  boot.placeLine.show(world.zone.name);
  boot.enter.textContent = reloadLabel();
  boot.reset.hidden = true;
  play.ladder?.setPlaying(false);
  boot.title.classList.remove('gone');
}

export function createZoneTravel(parts: ZoneTravelParts): ZoneTravel {
  const { world, zones, stage, scene, loot, events, saves, sound, queue, play, services } = parts;
  const warmZone: ZoneWarm = createZoneWarm({ world, zones, stage, actors: scene.actors, loot, rain: scene.rain });
  const progress: LoadProgress<ZonePart> = createLoadProgress(ZONE_LOAD);
  const veil: Veil = createVeil(element('fade', HTMLDivElement));
  const transition: ZoneTransition = createZoneTransition({
    veil,
    timers: createBrowserTimers(),
    now: (): number => performance.now(),
    onReport: (report: TransitionReport): void => {
      if (import.meta.env.DEV) noteInConsole(describeTransition(report));
    },
    onError: (error: unknown): void => showUnbuilt(parts, error),
  });
  const graphics: GraphicsChange = createPlayGraphics({
    stage,
    view: (): ZoneView => zones.view,
    settings: services.gameSettings,
    covered: (): boolean => transition.blocking,
    density: (amount: number): void => scene.particles.setDensity(amount),
    busy: (): boolean => fighting(world),
    menuOpen: (): boolean => play.pauseMenu.isOpen,
    standIns: createZoneStandIns({ world, actors: scene.actors, loot, rain: scene.rain }),
  });
  const raiseZone: () => Promise<BuiltZone> = raiseFor(parts, warmZone, progress, graphics.settle);
  let reported: Report | undefined;
  progress.follow((share: number): void => {
    veil.progress(share);
    reported?.(share, 1);
  });
  return {
    warmZone,
    showZone: async (changes: readonly WorldEvent[], report?: Report): Promise<BuiltZone> => {
      reported = report;
      progress.begin();
      events.presentScene(changes);
      scene.effects.clear();
      scene.particles.clear();
      sound.lifePlayback.stopGate();
      const built: BuiltZone = await raiseZone();
      report?.(1, 1);
      queue.length = 0;
      events.clearMoment();
      saves.hold(false);
      saves.persist();
      return built;
    },
    transition,
  };
}
