import { type Box3, type Material, type Ray, Raycaster, type Vector2 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createModelLoader } from './render/model-loader.ts';
import { uiActionForCommand } from '../sim/audio.ts';
import { type CharacterNeeds, seenCharacterNeeds, type WornBases, zoneCharacterNeeds } from '../sim/wear.ts';
import type { HeroAppearance } from '../sim/appearance.ts';
import { heroRig } from '../sim/hero.ts';
import { warnInConsole } from './backend/console-log.ts';
import { keepFrames, type FrameKeeper } from './frame-keeper.ts';
import { type PortalSdk, startPortalSdk } from './portal-sdk.ts';
import { sendAfterBreaks } from './ad-break.ts';
import type { WatchEffect } from './frame-watch.ts';
import { startTracking, type Tracker } from './track/track-start.ts';
import { visibleOverlays, type OverlayState } from './hud/overlay-core.ts';
import { element } from './dom-element.ts';
import { markPlaying } from './title-screen.ts';
import type { UiAction } from '../sim/content/audio.ts';
import { bootTitle, type TitleBoot } from './title-boot.ts';
import { startGameServices, type GameServices } from './game-services.ts';
import { mountTitleBuildLine } from './hud/title-build-line.ts';
import { createGameAudio, type GameAudio } from './game-audio.ts';
import type { HeroDef } from '../sim/content/types.ts';
import type { SaveData } from '../sim/save.ts';
import { toSave } from '../sim/save.ts';
import { createWorld } from '../sim/world/create.ts';
import type { WatchRequest, Watching } from './watch/replay-watch.ts';
import { fetchWatching, watchedWorld, watchRequest } from './watch/replay-watch.ts';
import type { WatchCaption } from './watch/watch-caption.ts';
import { createWatchCaption } from './watch/watch-caption.ts';
import { shippedShadeBrain } from './shade/shade-model.ts';
import type { GroundSpot } from './watch/duel-frame.ts';
import type { Command, GroundItem, ItemInstance, PlayerState, World, WorldEvent } from '../sim/world/types.ts';
import { audibleAssetBase } from './audio/dev-sound.ts';
import { pagePlay } from './backend/browser.ts';
import { notYouFor, watchElsewhere } from './hud/elsewhere-card.ts';
import type { Elsewhere } from './hud/elsewhere-card.ts';
import { playerHooks } from './hideout/hideout.ts';
import type { Input } from './input.ts';
import { createInput } from './input.ts';
import { defaultGraphicsForGpu } from './settings/settings.ts';
import { readGpu } from './perf/device-facts.ts';
import { createBrowserStore, storageReady } from './storage.ts';
import type { Mobile } from './mobile/mobile.ts';
import { startMobile } from './mobile/mobile.ts';
import type { LobbyFlow } from './lobby/lobby-flow.ts';
import { spokenName } from './lobby/lobby-model.ts';
import { keepHero, readHero, startingHero } from './lobby/hero-choice.ts';
import { createHeroSelection } from './lobby/hero-selection.ts';
import type { HeroSelection } from './lobby/hero-selection.ts';
import type { Leaderboard } from './backend/api.ts';
import type { NameVoiceClient } from './backend/name-voice.ts';
import { createBrowserNameVoice } from './opening/browser-voice.ts';
import type { CharacterLibrary, Dresser } from './render/character-loader.ts';
import { loadCharacters, loadNeeds, loadNeedsPaced, startPrivateAssets, usePrivateClips } from './render/character-loader.ts';
import type { PrivateClips } from './render/private-clips.ts';
import { browserClipDeps } from './render/private-clips.ts';
import { readAssetBase } from './audio/manifest.ts';
import { createIsoCamera, type IsoCamera } from './render/iso-camera.ts';
import { watchSize } from './render/element-size.ts';
import { standLift } from './render/terrain-lift.ts';
import type { LootView } from './render/loot-view.ts';
import { createLootView } from './render/loot-view.ts';
import { placeLabelId } from './render/place-label.ts';
import { createStage, type Stage } from './render/stage.ts';
import type { TurnGate, WarmPace } from './render/paced-work.ts';
import { browserPacer, heldWhile, turnGate } from './render/paced-work.ts';
import type { PlaceRef } from '../sim/content/markers.ts';
import { dressed, dressedProp, propDressing } from './render/surfaces.ts';
import type { ZoneView } from './render/zone-view.ts';
import { createZoneStage, firstPictures, lightZone, zoneParts, type ZoneParts, type ZoneStage } from './zone-stage.ts';
import { enterLabel, titleNotice } from './title-status.ts';
import { createdOrUnsupported, probeBrowser, RETRY, UnsupportedBrowser, unsupportedReason } from './browser-support.ts';
import { runStart } from './start-failure.ts';
import type { StatusLine } from './title-status.ts';
import { createSaveKeeper, type SaveKeeper } from './save-keeper.ts';
import type { BuiltZone } from './transition.ts';
import type { HurtVignette } from './vignette-hurt.ts';
import { createHurtVignette } from './vignette-hurt.ts';
import type { FigureGauge } from './render/figure-gauge.ts';
import { createFigureGauge, figureJoints } from './render/figure-gauge.ts';
import { reloadPage } from './gpu-release.ts';
import { createPlaySession, type PlaySession } from './play-session.ts';
import { createTitleWarm, followMistExit, titleWork, type TitleWarm } from './title-warm.ts';
import { createArrivalLoad, startTitle, type ArrivalLoad } from './title-start.ts';
import { createPlayHud, type PlayHud } from './play-hud.ts';
import { createPlayScene, type PlayScene } from './play-scene.ts';
import { createPlayEvents, gearListener, type MomentWeight, type PlayEvents } from './play-events.ts';
import { createPlayFrame, type PlayFrame } from './play-frame.ts';
import { createZoneTravel, type ZoneTravel } from './zone-travel.ts';
import { createPlayExtras, type PlayExtras } from './play-extras.ts';

const GAME = {
  nearPrepMs: 3,
} as const;

const titleLines: { current: StatusLine | null } = { current: null };

async function start(): Promise<void> {
  const watchAsked: WatchRequest | null = import.meta.env.DEV ? watchRequest(window.location.search, window.location.origin) : null;
  const serverUrl: string | undefined = watchAsked === null ? import.meta.env.VITE_SERVER_URL : undefined;
  const boot: TitleBoot = bootTitle({ lines: titleLines, serverUrl, build: import.meta.env.VITE_BUILD_ID, inPlay: (): boolean => session.playing });
  const { canvas, title, status, enter, vignette, statusLine, placeLine, mobile, overlayManager, launch } = boot;
  const hurtVignette: HurtVignette = createHurtVignette(vignette);
  statusLine.show('Loading…');
  const portalSdk: Promise<PortalSdk> = startPortalSdk();
  const unsupported: string | null = unsupportedReason(probeBrowser(window, Array.prototype));
  if (unsupported !== null) throw new UnsupportedBrowser(unsupported);
  const services: GameServices = await startGameServices({ title, serverUrl, watching: watchAsked !== null });
  boot.progress.report('settings', 1, 1);
  const { content, backend, account, loadingSave, lobby, gameSettings, titleBar, drawTitleKeys } = services;
  mountTitleBuildLine([title, element('lobby', HTMLDivElement)], content, mobile.touch);
  const stage: Stage = createdOrUnsupported((): Stage => createStage(canvas, mobile.quality.tier, gameSettings.get().graphics.display));
  if (mobile.quality.tier.name === 'desktop') gameSettings.adoptGraphicsDefault(defaultGraphicsForGpu(readGpu(stage.renderer.getContext()).renderer));
  stage.applyGraphics(gameSettings.preset(), gameSettings.get().graphics.display);
  const camera: IsoCamera = createIsoCamera(stage.camera, watchSize(canvas), undefined, 'adventure');
  const loader: GLTFLoader = createModelLoader();
  const privateClips: Promise<PrivateClips> = startPrivateAssets(browserClipDeps(readAssetBase(import.meta.env['VITE_ASSET_BASE']), loader), content.rigs.values());
  const dresser: Dresser = (dress: Readonly<Record<string, string>>, material: Material): Material => dressed(content, dress, material);

  const save: SaveData | null = await loadingSave;
  const portal: PortalSdk = await portalSdk;
  boot.progress.report('save', 1, 1);
  if (save !== null) {
    titleBar.current = save.bar;
    drawTitleKeys();
  }
  if (lobby !== null) void lobby.feed.refresh(true);
  const session: PlaySession = createPlaySession(save !== null);
  const inWorld = (): boolean => session.inWorld;
  const nameVoice: NameVoiceClient | null = createBrowserNameVoice(serverUrl);
  lobby?.feed.subscribe((board: Leaderboard | null): void => {
    if (board !== null) session.name(spokenName(board));
  });
  const keptHero: string | null = save === null ? readHero(createBrowserStore(), content) : null;
  const watching: Watching | null = watchAsked === null ? null : await fetchWatching(content, watchAsked);
  const world: World = watching !== null ? watchedWorld(watching) : createWorld(content, { now: Date.now(), seed: Date.now() >>> 0, save, opening: true, stash: backend.stash(), gold: backend.gold(), ...(keptHero === null ? {} : { hero: keptHero }) });
  if (watching === null) world.minionBrain = shippedShadeBrain();
  const follower = (): string | null => (world.porterUntil > world.now ? content.trade.porter.npc : null);
  const needsFor = (gear: WornBases, hero: string | null, appearance?: HeroAppearance): CharacterNeeds => zoneCharacterNeeds(content, world.zone, gear, hero, follower(), appearance);
  const seenNow = (): CharacterNeeds => seenCharacterNeeds(content, world.zone, world.player.equipped, world.player.hero, follower(), world.player.appearance);
  const tracker: Tracker = startTracking({ serverUrl, build: import.meta.env.VITE_BUILD_ID, world, touch: mobile.touch });
  overlayManager.subscribe((state: OverlayState): void => tracker.overlays(visibleOverlays(state)));
  let loadingStarter: boolean = save === null && watchAsked === null && world.ledger.waiting.length > 0;
  if (loadingStarter) services.minter?.prime((): void => {
    if (loadingStarter) services.minter?.pump(world);
  });
  const loadGate: TurnGate = turnGate(heldWhile(browserPacer(), (): boolean => overlayManager.live('chart')), GAME.nearPrepMs);
  const selection: HeroSelection = createHeroSelection({
    content,
    chosen: startingHero(content, save === null ? null : world.player.hero, keptHero),
    standing: (): PlayerState => world.player,
    entered: (): boolean => session.entered,
    keep: (id: string): void => keepHero(createBrowserStore(), id),
    send: (command: Command): void => send(command),
    restage: (): void => session.lobby?.restage(),
    ahead: (...asked: Parameters<LobbyFlow['ahead']>): void => session.lobby?.ahead(...asked),
    settled: (): Promise<void> => { wantCarried(); return pictures.items.settled(); },
    needs: (id: string, appearance?: HeroAppearance): CharacterNeeds => needsFor(world.player.equipped, id, appearance),
    load: (needs: CharacterNeeds): Promise<void> => loadNeeds(loader, content, dresser, library, needs, loadGate),
  });
  const propDresser: Dresser = (dress: Readonly<Record<string, string>>, material: Material): Material => dressedProp(content, dress, material, propDressing(world.zone));
  const parts: ZoneParts = zoneParts({ world, content, loader, scene: stage.scene, renderer: stage.renderer, quality: mobile.quality, gate: loadGate, nearPrepMs: GAME.nearPrepMs, inWorld });
  const bodies: Promise<CharacterLibrary> = loadCharacters(loader, content, dresser, seenNow());
  const pictured: () => Promise<void> = firstPictures({ after: bodies, world, waitMs: mobile.quality.tier.entryWaitMs });
  const [library, firstView]: [CharacterLibrary, ZoneView] = await Promise.all([bodies, parts.build()]);
  boot.progress.report('models', 1, 1);
  void privateClips.then((clips: PrivateClips): void => usePrivateClips(library, content.player.heroes.map((hero: HeroDef): string => hero.rig), clips));
  await Promise.all(world.heroes.filter((other: PlayerState): boolean => other.id !== world.player.id).map((other: PlayerState): Promise<void> => loadNeeds(loader, content, dresser, library, needsFor(other.equipped, other.hero, other.appearance), loadGate).catch((error: unknown): void => {
    warnInConsole(`Loading the body of hero ${other.id} failed: ${String(error)}`);
  })));
  const loot: LootView = createLootView(stage.scene, library, stage);
  const loadGear = (needs: CharacterNeeds): Promise<void> => loadNeeds(loader, content, dresser, library, needs, loadGate);
  const underneath: Promise<void> = loadGear(needsFor(world.player.equipped, world.player.hero, world.player.appearance)).catch((error: unknown): void => {
    warnInConsole(`Loading what the hero wears underneath failed: ${String(error)}`);
  });
  const loadGearPaced = (needs: CharacterNeeds): Promise<void> => loadNeedsPaced(loader, content, dresser, library, needs, loadGate);
  const gearAhead: (events: readonly WorldEvent[]) => void = gearListener(world, loadGear, loadGearPaced, warnInConsole, (): readonly GroundItem[] => play.hideout?.drops() ?? []);
  boot.progress.report('scene', 1, 4);
  loadingStarter = false;
  const zones: ZoneStage = createZoneStage(parts, firstView);
  const placeRay: Raycaster = new Raycaster();
  const rayAt = (pointer: Vector2): Ray => { placeRay.setFromCamera(pointer, stage.camera); return placeRay.ray; };
  lightZone(stage, world.zone);
  placeLine.show(world.zone.name);
  const sound: GameAudio = createGameAudio({ content, world, camera, canvas, assetBase: audibleAssetBase(import.meta.env['VITE_ASSET_BASE'], import.meta.env.DEV, window.location.search), quality: mobile.quality.tier.name, logSounds: import.meta.env.DEV });
  const { lifePlayback, playEvent, releaseHeld, playUi, quietBeds } = sound;
  const queue: Command[] = [];
  const sendNow = (command: Command): void => {
    if (watching !== null || (command.type === 'drop' && hideout?.dropItem(world, command.inventoryIndex) === true)) return;
    queue.push(command);
    tracker.command(command);
    const action: UiAction | null = uiActionForCommand(command);
    if (action !== null) playUi(action);
  };
  const send: (command: Command) => void = sendAfterBreaks(portal, sendNow);
  const scene: PlayScene = createPlayScene({ boot, services, world, stage, camera, loader, library, propDresser, zones });
  boot.progress.report('scene', 2, 4);
  const { particles, effects, actors } = scene;
  const gaugeHero = (): FigureGauge => createFigureGauge(figureJoints(content.rigs.get(heroRig(content, world.player.hero))?.bodyParts ?? {}));
  let figureGauge: FigureGauge = gaugeHero();
  const play: PlayHud = createPlayHud({
    boot,
    services,
    selection,
    sound,
    session,
    world,
    serverUrl,
    stage,
    camera,
    loader,
    dresser,
    library,
    loadGate,
    actors,
    effects,
    particles,
    zones,
    send,
    saves: (): SaveKeeper => saves,
    readBook: (item: ItemInstance): void => void opening.readBook(item),
    toLobby: (): void => {
      if (watching === null) void leavePlay()?.open();
    },
  });
  boot.progress.report('scene', 3, 4);
  const { pictures, pauseMenu, qualityTier, hud, overlays, hideout, ladder } = play;
  const wantCarried = (): void => {
    play.wantCarried();
    void titleWarm.followHero().catch((error: unknown): void => warnInConsole(`Loading the chosen hero's drops failed: ${String(error)}`));
  };
  if (watching === null && hideout?.copy.remote() !== true) services.minter?.prime();
  const input: Input = createInput(canvas, window, world, camera, hud, gameSettings, {
    ...playerHooks(hideout),
    network: (): string => hideout?.copy.diagnostics() ?? '',
    heightOf: (id: number): number => actors.heightOf(id),
    boundsOf: (id: number, out: Box3): boolean => actors.boundsOf(id, out),
    labelHover: (): number | null => overlays.labelHover(),
    clickMarker: (x: number, z: number, hostile: boolean): void => effects.clickMarker(x, z, hostile),
    aimPlace: (place: PlaceRef | null): void => {
      overlays.aimExit(placeLabelId(place));
      zones.markers.aim(place);
    },
    placeAt: (pointer: Vector2): PlaceRef | null => zones.markers.pick(rayAt(pointer)),
    wayComing: (exit: string): boolean => zones.wayComing(world, exit),
    portalUnder: (pointer: Vector2): boolean => effects.portalHit(rayAt(pointer)),
    usePlace: (place: PlaceRef): void => zones.markers.use(place),
    aimItem: (groundId: number | null): void => overlays.aimItem(groundId),
    unseen: loot.unseen,
    closeMap: (): boolean => play.minimap.close(),
    pause: (): void => (session.playing && !transition.blocking ? pauseMenu.open(null) : undefined),
  });
  const touch: Mobile = startMobile(mobile, { canvas, hudRoot: element('hud', HTMLDivElement), world, input, hud, camera, stage, itemNames: overlays.itemNames, feedback: launch.feedback, openMenu: (): void => {
      if (session.playing && !transition.blocking) pauseMenu.open(null);
    } });
  const inPlay = (): boolean => session.inWorld && !elsewhere.replaced && !transition.blocking && !touch.lost && !portal.paused();
  const extras: PlayExtras = createPlayExtras({
    boot,
    services,
    sound,
    session,
    scene,
    play,
    world,
    serverUrl,
    stage,
    camera,
    tracker,
    nameVoice,
    watching,
    send,
    measured: inPlay,
    loading: (): boolean => transition.blocking,
  });
  const { opening, glitches, perf, duelWatch } = extras;
  let watchCaptionView: WatchCaption | null = null;
  const saves: SaveKeeper = createSaveKeeper({
    save: (urgent: boolean): boolean => backend.save(toSave(world), { urgent }),
    flush: (): void => backend.flush(),
    elsewhere: (): boolean => watching !== null || hideout?.copy.remote() === true,
  });
  const { saveNow } = saves;

  const leavePlay = (): LobbyFlow | null => {
    overlayManager.send({ type: 'interrupt', cause: 'lobby' });
    ladder?.setPlaying(false);
    saveNow();
    perf.left();
    session.leave();
    markPlaying(document.body, false);
    quietBeds();
    releaseHeld();
    enter.textContent = enterLabel(true);
    titleBar.current = world.player.bar;
    drawTitleKeys();
    return session.lobby;
  };
  const loadWorn = (hero: PlayerState): Promise<void> => loadNeeds(loader, content, dresser, library, needsFor(hero.equipped, hero.hero, hero.appearance), loadGate);
  const events: PlayEvents = createPlayEvents({
    listeners: [
      (happened: readonly WorldEvent[]): void => tracker.world(happened),
      followMistExit(world, mobile.quality, inWorld, (): Promise<void> => titleWarm.crossMist()),
      gearAhead,
      (happened: readonly WorldEvent[]): void => actors.handle(happened, world),
      (happened: readonly WorldEvent[]): void => effects.handle(happened, world),
      (happened: readonly WorldEvent[]): void => overlays.handle(happened, world),
      (happened: readonly WorldEvent[]): void => glitches.handle(happened),
    ],
    play: playEvent,
    unseen: loot.unseen,
    lying: (): readonly GroundItem[] => world.ground,
    hud: (happened: readonly WorldEvent[]): void => hud.handleEvents(happened),
    takeMoment: (): MomentWeight | null => effects.takeMoment(),
    changed: (): void => saves.changed(),
    hurry: (): void => saves.hurry(),
    wantCarried,
    rewear: (): void => {
      loadWorn(world.player)
        .then((): void => actors.refreshWear(world))
        .catch((error: unknown): void => {
          warnInConsole(`Loading what the hero wears failed: ${String(error)}`);
        });
    },
    seconds: (): number => performance.now() / 1000,
  });
  const travel: ZoneTravel = createZoneTravel({ boot, services, sound, session, scene, play, extras, events, saves, world, stage, camera, zones, loot, queue, loadWorn });
  const { warmZone, showZone, transition } = travel;
  const { frame, resume }: PlayFrame = createPlayFrame({
    boot,
    services,
    sound,
    session,
    scene,
    play,
    extras,
    events,
    travel,
    saves,
    world,
    stage,
    camera,
    zones,
    loot,
    queue,
    input,
    touch,
    portal,
    tracker,
    hurtVignette,
    watching,
    caption: (): WatchCaption | null => watchCaptionView,
    figure: (): FigureGauge => figureGauge,
    replaced: (): boolean => elsewhere.replaced,
    stepped: (): void => keeper.stepped(),
  });
  window.addEventListener('resize', (): void => stage.resize());
  window.addEventListener('beforeunload', saveNow);
  const elsewhere: Elsewhere = watchElsewhere(element('hud', HTMLDivElement), pagePlay(), reloadPage, backend, notYouFor(account));
  const firstAim: GroundSpot = duelWatch?.aim(0) ?? world.player.pos;
  camera.snap(firstAim.x, firstAim.z, standLift(world.zone, world.content.props, firstAim.x, firstAim.z));
  const keeper: FrameKeeper = keepFrames({
    hud: element('hud', HTMLDivElement),
    frame,
    fault: (error: unknown): void => {
      warnInConsole(`A frame failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      touch.fault();
    },
    inPlay,
    hidden: (): void => { lifePlayback.stopGate(); saveNow(); },
    resumed: resume,
    noted: (effect: WatchEffect): void => {
      if (effect !== 'clear') perf.note(effect);
    },
  });
  const pauseBackground = (): boolean => session.lobbySteered || overlayManager.live('chart');
  const arrivalLoad: ArrivalLoad = createArrivalLoad();
  const steered = (): boolean => pauseBackground() || session.arriving;
  const chosenRig = (): string => heroRig(content, selection.pick.chosen);
  const titleWarm: TitleWarm = createTitleWarm(
    titleWork({ world, content, loader, dresser, library, gate: loadGate, rig: chosenRig, stage, actors, effects, loot, pictures, hud, steered, zones, settings: gameSettings, quality: mobile.quality, inWorld }),
    (): boolean => !session.playing && !transition.blocking && !session.lobbyOpen,
  );
  requestAnimationFrame((): void => hud.warm());
  void titleWarm.behind((pace: WarmPace): Promise<void> => warmZone(mobile.quality.tier.entryWaitMs, pauseBackground, arrivalLoad.reporter('world'), pace));
  wantCarried();

  status.classList.remove('failed');
  if (backend.freshStart()) statusLine.show(titleNotice('freshStart'));
  else if (backend.setAside()) statusLine.show(titleNotice('setAside'));
  else status.classList.add('quiet');
  startTitle({
    boot,
    services,
    selection,
    sound,
    session,
    saves,
    save,
    world,
    serverUrl,
    portal,
    tracker,
    stage,
    camera,
    loader,
    library,
    zones,
    transition,
    hud,
    opening,
    ladder,
    pauseMenu,
    queue,
    titleWarm,
    ready: (): Promise<unknown> => Promise.all([underneath, pictured(), effects.ready, titleWarm.arrive(arrivalLoad.reporter('finish'))]),
    load: arrivalLoad,
    qualityTier,
    leavePlay,
    wantCarried,
    dress: (hero: string): Promise<void> => loadNeeds(loader, content, dresser, library, needsFor(world.player.equipped, hero, world.player.appearance), loadGate),
    fetchBody: (hero: string, gear: WornBases, appearance?: HeroAppearance): Promise<void> => loadNeeds(loader, content, dresser, library, needsFor(gear, hero, appearance)),
    regauge: (): void => {
      figureGauge = gaugeHero();
    },
    rebuild: (): Promise<BuiltZone> => showZone([], arrivalLoad.reporter('world')),
    standHero: (): Promise<void> => loadWorn(world.player).then((): Promise<void> => actors.prepareHero(world)),
    watched: watching === null ? null : (): void => {
      watchCaptionView = createWatchCaption(duelWatch?.captionHolder ?? element('hud', HTMLDivElement));
    },
  });
}

document.documentElement.dataset['boot'] = RETRY.started;
runStart((): Promise<void> => storageReady().then(start), (): void => {
  titleLines.current?.freeze();
});
