import type { LineDef, ZoneAmbience as ZoneLight } from '../sim/content/types.ts';
import type { Command, World } from '../sim/world/types.ts';
import { voiceAudible } from './audio/settings.ts';
import type { PlayerEventBody } from './backend/api.ts';
import { warnInConsole } from './backend/console-log.ts';
import type { NameVoiceClient, SpokenName } from './backend/name-voice.ts';
import type { DebugHooks } from './debug-handle.ts';
import { attachDebug } from './debug-handle.ts';
import { element } from './dom-element.ts';
import type { GameAudio } from './game-audio.ts';
import { startGameGlitches } from './game-glitches.ts';
import type { GameServices } from './game-services.ts';
import type { GlitchView } from './glitch/glitch-view.ts';
import type { JournalCount } from './journal-count/journal-count.ts';
import { readHeroName } from './lobby/hero-name.ts';
import type { QualityName } from './mobile/quality.ts';
import type { Opening } from './opening/opening.ts';
import { createOpening } from './opening/opening.ts';
import type { DrawnScene, PerfReports } from './perf/perf-start.ts';
import { startPerfReports } from './perf/perf-start.ts';
import type { PlayHud } from './play-hud.ts';
import { startJournalCount } from './play-hud.ts';
import type { PlayScene } from './play-scene.ts';
import type { PlaySession } from './play-session.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import type { Stage } from './render/stage.ts';
import { rivalViews } from './rival/rival-lives-view.ts';
import { fetchRivalPilot } from './rival/rival-model.ts';
import type { RivalPlay } from './rival/rival-play.ts';
import { createRivalPlay } from './rival/rival-play.ts';
import { rivalSeedSource } from './rival/rival-seed.ts';
import type { GraphicsSettings } from './settings/settings.ts';
import { createBrowserStore } from './storage.ts';
import type { TitleBoot } from './title-boot.ts';
import type { Tracker } from './track/track-start.ts';
import type { DuelWatch } from './watch/duel-watch.ts';
import { createDuelWatch } from './watch/duel-watch.ts';
import type { Watching } from './watch/replay-watch.ts';

export interface PlayExtrasParts {
  readonly boot: TitleBoot;
  readonly services: GameServices;
  readonly sound: GameAudio;
  readonly session: PlaySession;
  readonly scene: PlayScene;
  readonly play: PlayHud;
  readonly world: World;
  readonly serverUrl: string | undefined;
  readonly stage: Stage;
  readonly camera: IsoCamera;
  readonly tracker: Tracker;
  readonly nameVoice: NameVoiceClient | null;
  readonly watching: Watching | null;
  readonly send: (command: Command) => void;
  readonly measured: () => boolean;
  readonly loading: () => boolean;
}

export interface PlayExtras {
  readonly opening: Opening;
  readonly glitches: GlitchView;
  readonly journalCount: JournalCount | null;
  readonly perf: PerfReports;
  readonly debug: DebugHooks;
  readonly duelWatch: DuelWatch | null;
  readonly rivalPlay: RivalPlay | null;
}

const hudRoot = (): HTMLDivElement => element('hud', HTMLDivElement);

function openingFor(parts: PlayExtrasParts): Opening {
  const { boot, services, sound, session, scene, world, stage, nameVoice } = parts;
  const { audio, controls, voice } = sound;
  const { lobby } = services;
  return createOpening({
    world,
    camera: parts.camera,
    hud: hudRoot(),
    touch: boot.mobile.touch,
    overlays: boot.overlayManager,
    pageVoice: {
      busy: (): boolean => audio.speaking().length > 0,
      soundOn: (): boolean => voiceAudible(controls.get()),
      say: (line: LineDef): void => void voice.play(line),
    },
    send: parts.send,
    nameOf: (): string | null => session.heroName ?? readHeroName(createBrowserStore()),
    fetchVoice: (): Promise<SpokenName | null> => (nameVoice === null || session.heroName === null ? Promise.resolve(null) : nameVoice.fetch()),
    playVoice: (clip: ArrayBuffer): Promise<void> => audio.playEcho(clip),
    setAmbience: (light: ZoneLight): void => stage.setAmbience(light),
    setRain: (amount: number): void => scene.rain.setWeather({ ...world.zone.weather, rain: amount }),
    refreshName: (): Promise<void> => (lobby === null ? Promise.resolve() : lobby.feed.refresh(true)),
  });
}

function glitchesFor({ world, stage, play, scene, send, camera }: PlayExtrasParts): GlitchView {
  const { actors, weather, rain, particles } = scene;
  return startGameGlitches({ world, stage, glitchSettings: play.glitchSettings, actors, send, weather, rain, camera, particles });
}

function perfFor(parts: PlayExtrasParts): PerfReports {
  const { mobile } = parts.boot;
  return startPerfReports({
    serverUrl: parts.serverUrl,
    build: import.meta.env.VITE_BUILD_ID,
    renderer: parts.stage.renderer,
    world: parts.world,
    touch: mobile.touch,
    tier: (): QualityName => mobile.quality.tier.name,
    drawn: (): DrawnScene => parts.stage.drawnScene(),
    graphics: (): GraphicsSettings => parts.services.gameSettings.get().graphics,
    inPlay: parts.measured,
    during: (since: number): string => parts.tracker.during(since),
    report: (events: readonly PlayerEventBody[]): void => parts.tracker.report(events),
  });
}

function duelFor({ watching, world, camera, stage }: PlayExtrasParts): DuelWatch | null {
  if (watching === null) return null;
  return createDuelWatch({ watching, world, camera, lens: stage.camera, hud: hudRoot(), pushFog: (by: number): void => stage.pushFog(by) });
}

function rivalFor({ boot, watching, world, camera, stage }: PlayExtrasParts): RivalPlay | null {
  if (watching !== null) return null;
  return createRivalPlay({
    world,
    camera,
    lens: stage.camera,
    ...rivalViews(hudRoot(), boot.canvas),
    pushFog: (by: number): void => stage.pushFog(by),
    loadPilot: fetchRivalPilot,
    seed: rivalSeedSource(window.location.search, import.meta.env.DEV),
    warn: warnInConsole,
  });
}

export function createPlayExtras(parts: PlayExtrasParts): PlayExtras {
  const { world, serverUrl, session, play, stage, sound, camera, send } = parts;
  const opening: Opening = openingFor(parts);
  const glitches: GlitchView = glitchesFor(parts);
  const journalCount: JournalCount | null = startJournalCount({ world, serverUrl, session, pauseMenu: play.pauseMenu });
  const perf: PerfReports = perfFor(parts);
  const debug: DebugHooks = attachDebug({ world, scene: stage.scene, renderer: stage.renderer, audio: sound.audio, sounds: sound.sounds, camera, send, loading: parts.loading });
  return { opening, glitches, journalCount, perf, debug, duelWatch: duelFor(parts), rivalPlay: rivalFor(parts) };
}
