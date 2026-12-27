import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { HeroAppearance } from '../sim/appearance.ts';
import type { SaveData } from '../sim/save.ts';
import type { WornBases } from '../sim/wear.ts';
import type { Command, World } from '../sim/world/types.ts';
import { afterBreak } from './ad-break.ts';
import type { Timers } from './backend/backend.ts';
import { warnInConsole } from './backend/console-log.ts';
import { readServerUrl } from './backend/server-url.ts';
import type { FrameSource } from './bounded-wait.ts';
import { BOUNDED_WAIT, nextFrameWithin } from './bounded-wait.ts';
import { createBrowserFrames, createBrowserTimers } from './browser-timers.ts';
import { createCharacterSwitch } from './character-switch.ts';
import { clearOutOn } from './clear-out.ts';
import { element } from './dom-element.ts';
import type { GameAudio } from './game-audio.ts';
import type { GameServices } from './game-services.ts';
import { reloadPage } from './gpu-release.ts';
import { createHintStore } from './hints-store.ts';
import type { Hud } from './hud/hud-api.ts';
import type { FrameTicks } from './hud/paint-rehearsal.ts';
import type { ArrivalPart, LoadProgress, Report } from './cover/load-progress.ts';
import { ARRIVAL_LOAD, createLoadProgress } from './cover/load-progress.ts';
import type { PauseMenu } from './hud/pause-menu.ts';
import { startKeepPrompt } from './keep/keep-start.ts';
import { fadePageOut } from './landing/leave.ts';
import { PLAYED_KEY, readPlayed } from './launch/played.ts';
import type { PeekedCharacter } from './lobby/character-peek.ts';
import type { GameBoard } from './lobby/game-board.ts';
import { readHeroName } from './lobby/hero-name.ts';
import type { HeroPick } from './lobby/hero-pick.ts';
import type { HeroSelection } from './lobby/hero-selection.ts';
import { wireStartOver } from './lobby/hero-selection.ts';
import type { LobbyDetail } from './lobby/lobby-detail.ts';
import { lobbyDetail } from './lobby/lobby-detail.ts';
import type { LobbyFlow } from './lobby/lobby-flow.ts';
import { createLobbyFlow } from './lobby/lobby-flow.ts';
import type { SheetView } from './lobby/lobby-screen.ts';
import { lobbyHero } from './lobby/lobby-sheet.ts';
import { createNameStep, wireEnter } from './lobby/name-step.ts';
import { createBrowserSuggester } from './lobby/name-suggester.ts';
import type { QualityName } from './mobile/quality.ts';
import type { Opening } from './opening/opening.ts';
import { arrivalColour } from './opening/wake-reveal.ts';
import type { PlaySession } from './play-session.ts';
import type { PortalSdk } from './portal-sdk.ts';
import type { CharacterLibrary } from './render/character-library.ts';
import { browserPacer, gpuPaced } from './render/paced-work.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import type { Stage } from './render/stage.ts';
import { WARM_UP, waitWithin } from './render/warm-up.ts';
import type { SaveKeeper } from './save-keeper.ts';
import { createBrowserStore } from './storage.ts';
import type { TitleBoot } from './title-boot.ts';
import { LOBBY_WAY, mistWay } from './title-gate.ts';
import type { GatePass } from './title-gate.ts';
import { markPlaying, wireHudAway, wireTitleKeys } from './title-screen.ts';
import { enterLabel } from './title-status.ts';
import { followSync } from './title-sync.ts';
import type { TitleWarm } from './title-warm.ts';
import { onceQuiet } from './title-warm.ts';
import type { Tracker } from './track/track-start.ts';
import type { BuiltZone, ZoneTransition } from './transition.ts';
import type { ZoneStage } from './zone-stage.ts';

const TITLE_START = {
  arrivalMs: 1000,
} as const;

export type ArrivalLoad = LoadProgress<ArrivalPart>;

export function createArrivalLoad(): ArrivalLoad {
  return createLoadProgress(ARRIVAL_LOAD);
}

export interface TitleParts {
  readonly boot: TitleBoot;
  readonly services: GameServices;
  readonly selection: HeroSelection;
  readonly sound: GameAudio;
  readonly session: PlaySession;
  readonly saves: SaveKeeper;
  readonly save: SaveData | null;
  readonly world: World;
  readonly serverUrl: string | undefined;
  readonly portal: PortalSdk;
  readonly tracker: Tracker;
  readonly stage: Stage;
  readonly camera: Pick<IsoCamera, 'arrive'>;
  readonly loader: GLTFLoader;
  readonly library: CharacterLibrary;
  readonly zones: ZoneStage;
  readonly transition: ZoneTransition;
  readonly hud: Hud;
  readonly opening: Opening;
  readonly ladder: GameBoard | null;
  readonly pauseMenu: PauseMenu;
  readonly queue: Command[];
  readonly titleWarm: TitleWarm;
  readonly ready: () => Promise<unknown>;
  readonly load: ArrivalLoad;
  readonly qualityTier: () => string;
  readonly leavePlay: () => LobbyFlow | null;
  readonly wantCarried: () => void;
  readonly dress: (hero: string) => Promise<void>;
  readonly fetchBody: (hero: string, gear: WornBases, appearance?: HeroAppearance) => Promise<void>;
  readonly regauge: () => void;
  readonly rebuild: () => Promise<BuiltZone>;
  readonly standHero: () => Promise<void>;
  readonly watched: (() => void) | null;
}

type KeepPrompt = ReturnType<typeof startKeepPrompt>;
type CharacterSwitch = ReturnType<typeof createCharacterSwitch>;

function startKeep(parts: TitleParts): KeepPrompt | null {
  const { boot, services, session, pauseMenu, transition } = parts;
  if (services.account === null) return null;
  return startKeepPrompt({
    account: services.account,
    world: parts.world,
    hud: element('hud', HTMLDivElement),
    lobby: element('lobby', HTMLDivElement),
    store: createBrowserStore(),
    setBusy: (busy: boolean): void => {
      boot.enter.disabled = busy;
      boot.reset.disabled = busy;
    },
    save: parts.saves.saveNow,
    cloud: (): boolean => services.backend.state() === 'cloud',
    inPlay: (): boolean => session.playing && !pauseMenu.isOpen && !transition.blocking && !boot.overlayManager.hasTop(),
    onAsking: (asking: boolean): void => boot.launch.yieldSeat(asking),
    toTitle: (): void => void (session.playing ? parts.leavePlay() : session.lobby)?.toTitle(),
  });
}

function inBackground(work: () => Promise<void>, what: string): void {
  onceQuiet((): void => void work().catch((error: unknown): void => warnInConsole(`${what} failed: ${String(error)}`)), TITLE_START.arrivalMs);
}

function showReady(parts: TitleParts): void {
  const { boot, titleWarm } = parts;
  boot.enter.disabled = false;
  if (boot.mobile.quality.tier.backgroundInPlay) inBackground(titleWarm.rest, 'Loading the remaining characters');
  boot.enter.textContent = enterLabel(parts.save !== null);
  boot.reset.hidden = true;
  boot.title.classList.add('ready');
  boot.launch.note('title_ready');
  parts.portal.ready();
}

function beginPlay(parts: TitleParts): void {
  const { boot, sound } = parts;
  parts.session.know(true);
  parts.saves.changed();
  boot.title.classList.add('gone');
  boot.launch.note('pressed_enter');
  parts.session.begin();
  markPlaying(document.body, true);
  parts.camera.arrive();
  parts.ladder?.setPlaying(true);
  sound.unlockAudio();
  sound.playUi('title_gone');
  sound.startZoneAmbience();
  if (!boot.mobile.quality.tier.backgroundInPlay && parts.world.zone.kind === 'void') inBackground(parts.titleWarm.crossMist, 'Preparing the area past the mist');
  else parts.zones.preloadNear();
  parts.tracker.entered();
}

function wireSwitch(parts: TitleParts, keep: KeepPrompt | null): CharacterSwitch {
  const { boot, services, session } = parts;
  return createCharacterSwitch({
    content: services.content,
    world: parts.world,
    backend: services.backend,
    store: createBrowserStore(),
    pick: parts.selection.pick,
    queue: parts.queue,
    titleBar: services.titleBar,
    rereads: [
      parts.selection.reset,
      services.drawTitleKeys,
      (): void => boot.launch.rereadPlayed(),
      (): void => parts.hud.rereadCharacter(),
      (): void => parts.opening.rereadCharacter(),
      (): void => services.minter?.forget(),
      (): void => keep?.rereadLevel(),
      parts.wantCarried,
      (): void => void services.lobby?.feed.refresh(true),
    ],
    forget: (known: boolean): void => {
      session.know(known);
      session.name(null);
      parts.saves.forget();
      boot.enter.textContent = enterLabel(known);
      parts.regauge();
    },
    dress: parts.dress,
    rebuild: parts.rebuild,
    areaAhead: parts.zones.preloadHere,
    standHero: (): Promise<void> => waitWithin(parts.standHero(), createBrowserTimers(), WARM_UP.bodiesWaitMs),
  });
}

function wireReset(parts: TitleParts): () => Promise<void> {
  const { boot, services } = parts;
  return wireStartOver({
    reset: boot.reset,
    enter: boot.enter,
    watching: parts.watched !== null,
    prepare: (): void => {
      parts.saves.forget();
      createHintStore(createBrowserStore()).clear();
      boot.launch.forgetPlayed();
      parts.sound.hushBeds();
    },
    erase: (): Promise<void> => services.backend.reset(),
    fade: fadePageOut,
    reload: reloadPage,
  });
}

function lobbyView(parts: TitleParts): SheetView {
  const { world, session } = parts;
  return {
    name: session.heroName ?? readHeroName(createBrowserStore()),
    hero: lobbyHero(parts.services.content, world.player, world.zone.name, readPlayed(createBrowserStore().read(PLAYED_KEY))),
    known: session.entered,
    heroes: parts.selection.pick.choice(),
  };
}

function browserTicks(): FrameTicks {
  const frames: FrameSource = createBrowserFrames();
  const timers: Timers = createBrowserTimers();
  return {
    next: (): Promise<void> => nextFrameWithin(frames, timers, BOUNDED_WAIT.frameMs),
    now: (): number => performance.now(),
  };
}

function wireLobby(parts: TitleParts, switcher: CharacterSwitch, startOver: () => Promise<void>): LobbyFlow {
  const { boot, services, selection, session, saves, stage, world, pauseMenu } = parts;
  const { pick } = selection;
  return createLobbyFlow({
    entered: (): boolean => session.entered,
    warmPacer: gpuPaced(browserPacer(), stage.gpu),
    tier: (): QualityName => boot.mobile.quality.tier.name,
    detail: (): LobbyDetail => lobbyDetail(services.gameSettings.preset()),
    restore: (): void => stage.resize(),
    wholeCanvas: (): void => stage.wholeCanvas(),
    clearOut: (): Promise<void> => clearOutOn(boot.mobile.quality.tier, browserPacer()),
    showFps: (): boolean => services.gameSettings.get().graphics.showFps,
    qualityTier: parts.qualityTier,
    root: element('lobby', HTMLDivElement),
    veil: element('lobby-veil', HTMLDivElement),
    title: boot.title,
    gateBack: (show: () => void): Promise<void> => boot.gate.back(show),
    hud: element('hud', HTMLDivElement),
    renderer: stage.renderer,
    content: services.content,
    library: parts.library,
    loader: parts.loader,
    lobby: services.lobby,
    look: selection.look,
    fetchBody: ({ hero, look }: PeekedCharacter): Promise<void> => parts.fetchBody(hero, look.equipped, look.appearance),
    creator: selection.creator,
    view: (): SheetView => lobbyView(parts),
    enterColour: (): string => arrivalColour(world),
    begin: (): void => beginPlay(parts),
    ready: (): Promise<void> => Promise.all([parts.ready(), switcher.ready()]).then((): void => undefined),
    rehearse: (): Promise<void> => {
      const drawn: Report = parts.load.reporter('interface');
      return parts.hud.rehearsePaint(browserTicks(), drawn).then((): void => drawn(1, 1));
    },
    load: parts.load,
    carried: switcher.carried,
    startOver: (): void => void startOver(),
    characters: {
      serverUrl: parts.serverUrl,
      persist: (): void => {
        boot.launch.keepPlayed();
        saves.persist();
      },
      hold: saves.hold,
      flush: (): void => services.backend.flush(),
      retire: (): void => services.backend.retire(),
      switched: (): Promise<void> => switcher.switched(),
      level: (): number | null => (session.entered ? world.player.level : null),
      hero: (): string | null => pick.chosen,
      zone: (): string => world.zone.id,
    },
    chooseHero: (id: string): void => void pick.choose(id),
    previewHero: (id: string | null): void => void pick.preview(id),
    openSettings: (): void => pauseMenu.open('graphics'),
    openFeedback: boot.launch.feedback,
    bed: parts.sound.lobbyBed,
  });
}

function wireEnterButton(parts: TitleParts, flow: LobbyFlow): void {
  const { boot, services, selection, session } = parts;
  const openLobby = (): void => afterBreak(parts.portal, 'start', (): void => void boot.gate.through((pass: GatePass): Promise<void> => flow.open(pass), flow.straight() ? mistWay(arrivalColour(parts.world)) : LOBBY_WAY));
  wireEnter({
    enter: boot.enter,
    begin: openLobby,
    failed: (): boolean => session.failed,
    straight: (): boolean => flow.straight(),
    step: createNameStep({
      card: boot.enter.parentElement ?? boot.title,
      enter: boot.enter,
      lobby: services.lobby,
      fresh: parts.save === null,
      store: createBrowserStore(),
      body: (): ReturnType<HeroPick['body']> => selection.pick.body(),
      suggester: createBrowserSuggester(parts.serverUrl),
      account: (): Promise<boolean> => services.backend.account(),
    }),
  });
}

export function startTitle(parts: TitleParts): void {
  const { boot, services, session } = parts;
  parts.zones.prepareNear();
  boot.progress.finish();
  followSync(services.backend, services.showSync, readServerUrl(parts.serverUrl).kind === 'ok');
  const keep: KeepPrompt | null = startKeep(parts);
  showReady(parts);
  wireTitleKeys(boot.title, boot.enter);
  wireHudAway(document.body, element('hud', HTMLDivElement));
  const switcher: CharacterSwitch = wireSwitch(parts, keep);
  const flow: LobbyFlow = wireLobby(parts, switcher, wireReset(parts));
  session.attach(flow);
  onceQuiet((): void => void flow.warm(), TITLE_START.arrivalMs);
  if (parts.watched !== null) {
    parts.watched();
    beginPlay(parts);
  }
  boot.gate.voice(parts.sound.playUi);
  wireEnterButton(parts, flow);
}
