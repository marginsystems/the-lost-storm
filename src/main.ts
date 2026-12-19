import { type Box3, type Material, type Ray, Raycaster, type Vector2 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { uiActionForCommand } from '../sim/audio.ts';
import { type CharacterNeeds, type WornBases, zoneCharacterNeeds } from '../sim/wear.ts';
import type { HeroAppearance } from '../sim/appearance.ts';
import { keepZones } from '../sim/zone-cache.ts';
import { carriedPictures, goodsPictures } from '../sim/pictures.ts';
import { heroRig } from '../sim/hero.ts';
import { noteInConsole, warnInConsole } from './backend/console-log.ts';
import { keepFrames, type FrameKeeper } from './frame-keeper.ts';
import { HOST } from './host.ts';
import { type PortalSdk, startPortalSdk } from './portal-sdk.ts';
import { afterBreak, sendAfterBreaks } from './ad-break.ts';
import type { WatchEffect } from './frame-watch.ts';
import { startPerfReports, type PerfReports } from './perf/perf-start.ts';
import { startTracking, type Tracker } from './track/track-start.ts';
import { visibleOverlays, type OverlayState } from './hud/overlay-core.ts';
import { element } from './dom-element.ts';
import { startKeepPrompt } from './keep/keep-start.ts';
import { createCharacterSwitch } from './character-switch.ts';
import { fadePageOut } from './landing/leave.ts';
import { markPlaying, wireHudAway, wireTitleKeys } from './title-screen.ts';
import type { UiAction } from '../sim/content/audio.ts';
import { bootTitle, type TitleBoot } from './title-boot.ts';
import { startGameServices, type GameServices } from './game-services.ts';
import { mountTitleBuildLine } from './hud/title-build-line.ts';
import { createPlayOverlays } from './play-overlays.ts';
import { startGameGlitches } from './game-glitches.ts';
import { createGameAudio, type GameAudio } from './game-audio.ts';
import type { HeroDef, LineDef, ZoneAmbience as ZoneLight } from '../sim/content/types.ts';
import type { SaveData } from '../sim/save.ts';
import { toSave } from '../sim/save.ts';
import { createWorld } from '../sim/world/create.ts';
import { insideAwakeMoment } from '../sim/world/moments.ts';
import { prepareZonesWork } from '../sim/world/zones.ts';
import { MAX_STEP, stepWorld } from '../sim/world/step.ts';
import type { DebugHooks } from './debug-handle.ts';
import type { WatchRequest, Watching } from './watch/replay-watch.ts';
import { fetchWatching, watchCaption, watchedWorld, watchRequest, watchTicks } from './watch/replay-watch.ts';
import type { WatchCaption } from './watch/watch-caption.ts';
import { createWatchCaption } from './watch/watch-caption.ts';
import type { RivalPlay } from './rival/rival-play.ts';
import { createRivalPlay } from './rival/rival-play.ts';
import { fetchRivalPilot } from './rival/rival-model.ts';
import { companyVoice } from './shade/company-voice.ts';
import { shippedShadeBrain } from './shade/shade-model.ts';
import { rivalSeedSource } from './rival/rival-seed.ts';
import { rivalViews } from './rival/rival-lives-view.ts';
import type { DuelWatch } from './watch/duel-watch.ts';
import { createDuelWatch } from './watch/duel-watch.ts';
import type { GroundSpot } from './watch/duel-frame.ts';
import { attachDebug } from './debug-handle.ts';
import type { Command, GroundItem, ItemInstance, PlayerState, World, WorldEvent } from '../sim/world/types.ts';
import { voiceAudible } from './audio/settings.ts';
import { audibleAssetBase } from './audio/dev-sound.ts';
import { pagePlay } from './backend/browser.ts';
import { notYouFor, watchElsewhere } from './hud/elsewhere-card.ts';
import type { Elsewhere } from './hud/elsewhere-card.ts';
import { type Hideout, playerHooks, startHideout } from './hideout/hideout.ts';
import type { MapCharacter } from './minimap/marks.ts';
import { startAuction } from './auction/auction-start.ts';
import { createHud } from './hud/hud.ts';
import type { Hud, HudApi } from './hud/hud-api.ts';
import { startProfile } from './profile/profile-start.ts';
import type { Input } from './input.ts';
import { createInput } from './input.ts';
import { type PauseMenu, type PrivacyControls, createPauseMenu } from './hud/pause-menu.ts';
import { frameGate, stoppedAtBreak, type FrameGate } from './frame-gate.ts';
import { createFramePace, type FramePace } from './frame-pace.ts';
import type { GraphicsPreset, GraphicsSettings, SettingsSection } from './settings/settings.ts';
import { defaultGraphicsForGpu } from './settings/settings.ts';
import { readGpu } from './perf/device-facts.ts';
import { createHintStore } from './hints-store.ts';
import type { ObjectiveMarker } from './objective/objective-marker.ts';
import { createObjectiveMarker } from './objective/objective-marker.ts';
import { createBrowserStore, storageReady } from './storage.ts';
import type { Mobile } from './mobile/mobile.ts';
import { startMobile } from './mobile/mobile.ts';
import type { QualityName, QualityTier } from './mobile/quality.ts';
import { mountGameBoard } from './lobby/game-board.ts';
import type { GameBoard } from './lobby/game-board.ts';
import { createLobbyFlow } from './lobby/lobby-flow.ts';
import type { LobbyFlow } from './lobby/lobby-flow.ts';
import type { SheetView } from './lobby/lobby-screen.ts';
import { lobbyHero } from './lobby/lobby-sheet.ts';
import { PLAYED_KEY, readPlayed } from './launch/played.ts';
import { spokenName } from './lobby/lobby-model.ts';
import { createNameStep, wireEnter } from './lobby/name-step.ts';
import { createBrowserSuggester } from './lobby/name-suggester.ts';
import { readHeroName } from './lobby/hero-name.ts';
import { keepHero, readHero, startingHero } from './lobby/hero-choice.ts';
import { createHeroSelection, wireStartOver } from './lobby/hero-selection.ts';
import type { HeroSelection } from './lobby/hero-selection.ts';
import type { HeroPick } from './lobby/hero-pick.ts';
import type { Minimap } from './minimap/minimap.ts';
import { createMinimap } from './minimap/minimap.ts';
import type { Leaderboard, PlayerEventBody } from './backend/api.ts';
import type { NameVoiceClient, SpokenName } from './backend/name-voice.ts';
import { createBrowserNameVoice } from './opening/browser-voice.ts';
import { createOpening, firstWake, WAKE_VEIL, type Opening } from './opening/opening.ts';
import { createBrowserJournalCountClient } from './journal-count/browser-journal-count.ts';
import type { JournalCountClient } from './backend/journal-count-api.ts';
import { loadCountLines } from './journal-count/count-lines.ts';
import type { JournalCount } from './journal-count/journal-count.ts';
import { createJournalCount } from './journal-count/journal-count.ts';
import type { GlitchView } from './glitch/glitch-view.ts';
import { createGlitchSettings } from './glitch/glitch-settings.ts';
import type { GlitchSettingsStore } from './glitch/glitch-settings.ts';
import type { Actors } from './render/actors.ts';
import { createActors } from './render/actors.ts';
import type { CharacterLibrary, Dresser } from './render/character-loader.ts';
import { loadCharacters, loadNeeds, loadRemainingCharacters, startPrivateAssets, usePrivateClips } from './render/character-loader.ts';
import type { PrivateClips } from './render/private-clips.ts';
import { browserClipDeps } from './render/private-clips.ts';
import { readAssetBase } from './audio/manifest.ts';
import { createEffects } from './render/effects.ts';
import type { Moment } from './render/time-moment.ts';
import { momentScale, NO_MOMENT, startMoment } from './render/time-moment.ts';
import type { MomentEffects } from './render/moment-effects.ts';
import { momentEffects } from './render/moment-effects.ts';
import { createWard, type Ward } from './render/ward.ts';
import { horizons } from './render/horizons.ts';
import { createIsoCamera, type IsoCamera } from './render/iso-camera.ts';
import { watchSize } from './render/element-size.ts';
import { standLift } from './render/terrain-lift.ts';
import { cutawayCompany, setCutawayCompany } from './render/prop-cutaway.ts';
import { cameraSight } from './render/sight.ts';
import { startItemPictures } from './render/item-pictures-start.ts';
import { fightNear } from './render/fight-near.ts';
import type { LootView } from './render/loot-view.ts';
import { createLootView } from './render/loot-view.ts';
import type { Overlays } from './render/overlays.ts';
import { placeLabelId } from './render/place-label.ts';
import type { ParticleSystem } from './render/particles.ts';
import { createParticles } from './render/particles.ts';
import { createStage, type Stage } from './render/stage.ts';
import { primePaced, WARM_UP, waitWithin, warmUp, warmUpWithin } from './render/warm-up.ts';
import type { FramePacer, LatestPaced, TurnGate } from './render/paced-work.ts';
import { browserPacer, gpuPaced, heldWhile, latestPaced, turnGate, warmupPacer } from './render/paced-work.ts';
import type { Sky } from './render/sky-weather.ts';
import { createSky } from './render/sky-weather.ts';
import type { RenderScale } from './render/render-scale.ts';
import { createRenderScale } from './render/render-scale.ts';
import type { Rainfall } from './render/rainfall.ts';
import { createRainfall } from './render/rainfall.ts';
import type { PlaceMarkers } from './render/place-markers.ts';
import { createPlaceMarkers, settledMarkers } from './render/place-markers.ts';
import type { PlaceRef } from '../sim/content/markers.ts';
import { dressed, dressedProp, propDressing } from './render/surfaces.ts';
import type { ZoneView } from './render/zone-view.ts';
import { buildZoneView, preloadZones, releaseOtherZones } from './render/zone-view.ts';
import { keptZonesOf, nearZonesOf } from './render/zone-assets.ts';
import { createBrowserTimers } from './browser-timers.ts';
import { readServerUrl } from './backend/server-url.ts';
import { followSync } from './title-sync.ts';
import { enterLabel, reloadLabel, titleNotice, unbuiltZoneLine } from './title-status.ts';
import { createdOrUnsupported, probeBrowser, RETRY, UnsupportedBrowser, unsupportedReason } from './browser-support.ts';
import { runStart } from './start-failure.ts';
import type { StatusLine } from './title-status.ts';
import { changesSave, urgentEvents } from './save-events.ts';
import type { BuiltZone, TransitionReport, ZoneTransition } from './transition.ts';
import { createZoneTransition, describeTransition, veilColour } from './transition.ts';
import { createVeil } from './veil.ts';
import type { HurtVignette } from './vignette-hurt.ts';
import { createHurtVignette } from './vignette-hurt.ts';
import type { FigureGauge } from './render/figure-gauge.ts';
import { createFigureGauge, figureJoints } from './render/figure-gauge.ts';
import { untilCycleEnds } from './loading-mark.ts';
import { reloadPage } from './gpu-release.ts';
import { whenIdle } from './when-idle.ts';

const GAME = {
  maxFrame: 0.1,
  nearPrepMs: 3,
  saveEvery: 2,
  titleArrivalMs: 1000,
} as const;

const titleLines: { current: StatusLine | null } = { current: null };

async function start(): Promise<void> {
  const watchAsked: WatchRequest | null = import.meta.env.DEV ? watchRequest(window.location.search, window.location.origin) : null;
  const serverUrl: string | undefined = watchAsked === null ? import.meta.env.VITE_SERVER_URL : undefined;
  const { canvas, title, status, enter, reset, vignette, statusLine, placeLine, mobile, overlayManager, launch }: TitleBoot = bootTitle({ lines: titleLines, serverUrl, build: import.meta.env.VITE_BUILD_ID, inPlay: (): boolean => playing });
  const hurtVignette: HurtVignette = createHurtVignette(vignette);
  statusLine.show('Loading…');
  const portalSdk: Promise<PortalSdk> = startPortalSdk();
  const unsupported: string | null = unsupportedReason(probeBrowser(window, Array.prototype));
  if (unsupported !== null) throw new UnsupportedBrowser(unsupported);
  const { content, backend, account, showSync, loadingSave, minter, lobby, gameSettings, steerPorter, titleBar, drawTitleKeys, language }: GameServices = await startGameServices({ title, serverUrl, watching: watchAsked !== null });
  mountTitleBuildLine([title, element('lobby', HTMLDivElement)], content, mobile.touch);
  const stage: Stage = createdOrUnsupported((): Stage => createStage(canvas, mobile.quality.tier, gameSettings.get().graphics.display));
  if (mobile.quality.tier.name === 'desktop') gameSettings.adoptGraphicsDefault(defaultGraphicsForGpu(readGpu(stage.renderer.getContext()).renderer));
  const camera: IsoCamera = createIsoCamera(stage.camera, watchSize(canvas));
  const loader: GLTFLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const privateClips: Promise<PrivateClips> = startPrivateAssets(browserClipDeps(readAssetBase(import.meta.env['VITE_ASSET_BASE']), loader), content.rigs.values());
  const dresser: Dresser = (dress: Readonly<Record<string, string>>, material: Material): Material => dressed(content, dress, material);

  const save: SaveData | null = await loadingSave;
  const portal: PortalSdk = await portalSdk;
  if (save !== null) {
    titleBar.current = save.bar;
    drawTitleKeys();
  }
  if (lobby !== null) void lobby.feed.refresh(true);
  let heroName: string | null = null;
  const nameVoice: NameVoiceClient | null = createBrowserNameVoice(serverUrl);
  lobby?.feed.subscribe((board: Leaderboard | null): void => {
    if (board !== null) heroName = spokenName(board);
  });
  const keptHero: string | null = save === null ? readHero(createBrowserStore(), content) : null;
  const watching: Watching | null = watchAsked === null ? null : await fetchWatching(content, watchAsked);
  const world: World = watching !== null ? watchedWorld(watching) : createWorld(content, { now: Date.now(), seed: Date.now() >>> 0, save, opening: true, stash: backend.stash(), gold: backend.gold(), ...(keptHero === null ? {} : { hero: keptHero }) });
  if (watching === null) world.minionBrain = shippedShadeBrain();
  const needsFor = (gear: WornBases, hero: string | null, appearance?: HeroAppearance): CharacterNeeds => zoneCharacterNeeds(content, world.zone, gear, hero, world.porterUntil > world.now ? content.trade.porter.npc : null, appearance);
  const tracker: Tracker = startTracking({ serverUrl, build: import.meta.env.VITE_BUILD_ID, world, touch: mobile.touch });
  overlayManager.subscribe((state: OverlayState): void => tracker.overlays(visibleOverlays(state)));
  let entered: boolean = save !== null;
  const loadGate: TurnGate = turnGate(browserPacer(), GAME.nearPrepMs);
  const { pick, creator, look, reset: resetCreator }: HeroSelection = createHeroSelection({
    content,
    chosen: startingHero(content, save === null ? null : world.player.hero, keptHero),
    standing: (): PlayerState => world.player,
    entered: (): boolean => entered,
    keep: (id: string): void => keepHero(createBrowserStore(), id),
    send: (command: Command): void => send(command),
    restage: (): void => flow.restage(),
    settled: (): Promise<void> => { wantCarried(); return pictures.items.settled(); },
    needs: (id: string, appearance?: HeroAppearance): CharacterNeeds => needsFor(world.player.equipped, id, appearance),
    load: (needs: CharacterNeeds): Promise<void> => loadNeeds(loader, content, dresser, library, needs, loadGate),
  });
  const propDresser: Dresser = (dress: Readonly<Record<string, string>>, material: Material): Material => dressedProp(content, dress, material, propDressing(world.zone));
  const [library, firstView]: [CharacterLibrary, ZoneView] = await Promise.all([loadCharacters(loader, content, dresser, needsFor(world.player.equipped, world.player.hero, world.player.appearance)), buildZoneView(loader, content, world.zone, stage.scene, mobile.quality.tier.name, stage.renderer)]);
  void privateClips.then((clips: PrivateClips): void => usePrivateClips(library, content.player.heroes.map((hero: HeroDef): string => hero.rig), clips));
  await Promise.all(world.heroes.filter((other: PlayerState): boolean => other.id !== world.player.id).map((other: PlayerState): Promise<void> => loadNeeds(loader, content, dresser, library, needsFor(other.equipped, other.hero, other.appearance), loadGate).catch((error: unknown): void => {
    warnInConsole(`Loading the body of hero ${other.id} failed: ${String(error)}`);
  })));
  const loot: LootView = await createLootView(loader, stage.scene, library);
  let zoneView: ZoneView = firstView;
  keepZones(world.zone, keptZonesOf(world, mobile.quality.tier.releaseOtherZones));
  let markers: PlaceMarkers = createPlaceMarkers(stage.scene, loader, content, world.zone, world);
  const placeRay: Raycaster = new Raycaster();
  const rayAt = (pointer: Vector2): Ray => { placeRay.setFromCamera(pointer, stage.camera); return placeRay.ray; };
  stage.setAmbience(world.zone.ambience);
  stage.setHeroLight(world.zone.heroLight);
  placeLine.show(world.zone.name);
  const { lifePlayback, controls, audio, sounds, voice, playEvent, updateAudio, releaseHeld, playUi, startZoneAmbience, lobbyBed, quietBeds, hushBeds, unlockAudio, speakAt }: GameAudio = createGameAudio({ content, world, camera, canvas, assetBase: audibleAssetBase(import.meta.env['VITE_ASSET_BASE'], import.meta.env.DEV, window.location.search), logSounds: import.meta.env.DEV });
  const queue: Command[] = [];
  const sendNow = (command: Command): void => {
    if (watching !== null || (command.type === 'drop' && hideout?.dropItem(world, command.inventoryIndex) === true)) return;
    queue.push(command);
    tracker.command(command);
    const action: UiAction | null = uiActionForCommand(command);
    if (action !== null) playUi(action);
  };
  const send: (command: Command) => void = sendAfterBreaks(portal, sendNow);
  const particles: ParticleSystem = createParticles(stage.scene);
  const weather: Sky = createSky(stage.scene);
  const rain: Rainfall = createRainfall(stage, mobile.quality, gameSettings);
  const applyWeather = (zone: World['zone']): void => {
    weather.setLightning(zone.weather.lightning);
    rain.setWeather(zone.weather);
  };
  applyWeather(world.zone);
  const renderScale: RenderScale = createRenderScale(stage.renderer.getPixelRatio(), mobile.quality.tier.frameRate);
  const effects: MomentEffects = momentEffects(createEffects(stage.scene, particles, camera, (power: number): void => weather.pulse(power), (): boolean => !gameSettings.get().graphics.streakEffects), { scene: stage.scene, loader, content, library, dresser: propDresser, tier: mobile.quality.tier, particles, flash: (power: number): void => weather.strike(power), trauma: (amount: number): void => camera.addTrauma(amount) }, stage, stage.camera);
  effects.setTorches(zoneView.flames);
  const ward: Ward = createWard(stage.scene);
  const actors: Actors = createActors(stage.scene, library, world, stage.sceneSamples > 0, cameraSight(stage.camera), particles);
  let figureGauge: FigureGauge = createFigureGauge(figureJoints(content.rigs.get(heroRig(content, world.player.hero))?.bodyParts ?? {}));
  const pictures = startItemPictures({ content, library, loader, dresser, hero: (): string => pick.chosen, refresh: (): void => { hud.refreshItems(); profilePanel?.refreshItems(); }, busy: (): boolean => fightNear(world) });
  const wantCarried = (): void => pictures.items.want([...carriedPictures(content, world.player), ...goodsPictures(content)]);
  const glitchSettings: GlitchSettingsStore = createGlitchSettings(createBrowserStore());
  const pauseMenu: PauseMenu = createPauseMenu(element('hud', HTMLDivElement), {
    overlays: overlayManager,
    settings: gameSettings,
    rarities: content.rarities,
    glitches: glitchSettings,
    audio: controls,
    soundHealth: audio.health,
    feedback: launch.feedback, language: language((): void => { saveNow(); void fadePageOut().then(reloadPage); }),
    onOpen: (): void => playUi('panel_open'),
    onClose: (): void => playUi('panel_close'),
    life: (): number => world.player.life,
    onTitle: (): void => {
      if (watching === null) void leavePlay()?.open();
    },
  });

  const qualityTier = (): string => (mobile.quality.tier.name === 'desktop' ? gameSettings.get().graphics.quality : `${gameSettings.get().graphics.quality} ${mobile.quality.tier.name}`);
  const hudApi: HudApi = {
    world,
    send,
    itemImage: (item: ItemInstance): string | null => pictures.items.image(item),
    unverified: (item: ItemInstance): boolean => minter?.unverified(world, item) ?? false,
    audio: controls,
    settings: gameSettings,
    openSettings: (section: SettingsSection): void => pauseMenu.open(section),
    feedback: launch.feedback,
    playUi,
    voice,
    readBook: (item: ItemInstance): void => void opening.readBook(item),
    touch: mobile.touch,
    qualityTier: (): string => `${qualityTier()} · ${stage.graphicsInfo()}`,
    overlays: overlayManager,
    auction: startAuction({ content, serverUrl, backend, world, send, save: (): void => saveNow(), unverified: (item: ItemInstance): boolean => minter?.unverified(world, item) ?? true }), linkItem: (item: ItemInstance): boolean => hideout?.linkItem(item) ?? false,
  };
  const hud: Hud = createHud(element('hud', HTMLDivElement), hudApi);
  const profilePanel = startProfile(lobby, { api: hudApi, content, pictures, hosts: { play: element('hud', HTMLDivElement), lobby: element('lobby', HTMLDivElement) } });
  const callout = companyVoice({ server: serverUrl, fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init), speak: speakAt, audible: (): boolean => playing && !document.hidden && !pauseMenu.isOpen && !hud.coversScene() && voiceAudible(controls.get()) && audio.speaking().length === 0 });
  const overlays: Overlays = createPlayOverlays({ callout, world, camera, touch: mobile.touch, gameSettings, actors, hud, send, clickMarker: (x: number, z: number, hostile: boolean): void => effects.clickMarker(x, z, hostile), dropAt: (id: number): GroundItem | null => hideout?.dropAt(id) ?? null, pickupDrop: (id: number): boolean => hideout?.pickupDrop(id) ?? false });
  const hideout: Hideout | null = startHideout(serverUrl, { controls, emote: actors.emote, scene: stage.scene, library, content, feather: stage.sceneSamples > 0, camera, labels: element('overlays', HTMLDivElement), hud: element('hud', HTMLDivElement), loader, dresser, gate: loadGate, sight: cameraSight(stage.camera), screen: hud, send, sync: (): Promise<void> => { dirty = true; saveNow(); return backend.sync(); }, copySave: async (): Promise<boolean> => { if (saveHeld) return false; dirty = true; urgent = true; saveNow(); await backend.sync(); return backend.settled(); }, reload: reloadPage, openProfile: lobby === null ? null : (name: string): void => lobby.profiles.open(name), speak: speakAt, headRiseOf: (id: number, dt: number): number => actors.headRiseOf(id, dt), effects, particles, build: import.meta.env.VITE_BUILD_ID, onAuctionSold: (): void => hudApi.auction?.refresh(), attachPrivacy: (privacy: PrivacyControls): void => pauseMenu.attachPrivacy(privacy) });
  const objectiveMarker: ObjectiveMarker = createObjectiveMarker(stage.scene, camera, element('hud', HTMLDivElement), hud.targets);
  const ladder: GameBoard | null = lobby === null ? null : mountGameBoard(element('hud', HTMLDivElement), lobby, { isToggleKey: (code: string): boolean => gameSettings.keys().actionOf(code) === 'ladder', overlays: overlayManager });
  const minimap: Minimap = createMinimap(element('hud', HTMLDivElement), { world, touch: mobile.touch, send, clickMarker: (x: number, z: number, hostile: boolean): void => effects.clickMarker(x, z, hostile), isToggleKey: (code: string): boolean => gameSettings.keys().actionOf(code) === 'minimap', characters: (): readonly MapCharacter[] => hideout?.characters() ?? [] });
  const input: Input = createInput(canvas, window, world, camera, hud, gameSettings, {
    ...playerHooks(hideout),
    network: (): string => hideout?.copy.diagnostics() ?? '',
    heightOf: (id: number): number => actors.heightOf(id),
    boundsOf: (id: number, out: Box3): boolean => actors.boundsOf(id, out),
    labelHover: (): number | null => overlays.labelHover(),
    clickMarker: (x: number, z: number, hostile: boolean): void => effects.clickMarker(x, z, hostile),
    aimPlace: (place: PlaceRef | null): void => {
      overlays.aimExit(placeLabelId(place));
      markers.aim(place);
    },
    placeAt: (pointer: Vector2): PlaceRef | null => markers.pick(rayAt(pointer)),
    portalUnder: (pointer: Vector2): boolean => effects.portalHit(rayAt(pointer)),
    usePlace: (place: PlaceRef): void => markers.use(place),
    aimItem: (groundId: number | null): void => overlays.aimItem(groundId),
    pause: (): void => (playing && !transition.blocking ? pauseMenu.open(null) : undefined),
  });
  const applyGraphics = (): void => {
    const preset: GraphicsPreset = gameSettings.preset();
    stage.applyGraphics(preset, gameSettings.get().graphics.display);
    particles.setDensity(preset.effectsDensity);
    zoneView.setGraphics(preset);
  };
  gameSettings.subscribe(applyGraphics);
  applyGraphics();
  const touch: Mobile = startMobile(mobile, { canvas, hudRoot: element('hud', HTMLDivElement), world, input, hud, camera, stage, itemNames: overlays.itemNames, feedback: launch.feedback, openMenu: (): void => {
      if (playing && !transition.blocking) pauseMenu.open(null);
    } });
  const opening: Opening = createOpening({ world, camera, hud: element('hud', HTMLDivElement), touch: mobile.touch, overlays: overlayManager, pageVoice: { busy: (): boolean => audio.speaking().length > 0, soundOn: (): boolean => voiceAudible(controls.get()), say: (line: LineDef): void => void voice.play(line) }, send, nameOf: (): string | null => heroName ?? readHeroName(createBrowserStore()), fetchVoice: (): Promise<SpokenName | null> => (nameVoice === null || heroName === null ? Promise.resolve(null) : nameVoice.fetch()), playVoice: (clip: ArrayBuffer): Promise<void> => audio.playEcho(clip), setAmbience: (light: ZoneLight): void => stage.setAmbience(light), setRain: (amount: number): void => rain.setWeather({ ...world.zone.weather, rain: amount }), refreshName: (): Promise<void> => (lobby === null ? Promise.resolve() : lobby.feed.refresh(true)) });
  const glitches: GlitchView = startGameGlitches({ world, stage, glitchSettings, actors, send, weather, rain, camera, particles });
  const journalCountClient: JournalCountClient | null = createBrowserJournalCountClient(serverUrl);
  const journalCount: JournalCount | null = journalCountClient === null ? null : createJournalCount({ world, hud: element('hud', HTMLDivElement), client: journalCountClient, lines: loadCountLines(), store: createBrowserStore(), onScreen: (): boolean => playing && !pauseMenu.isOpen });
  const perf: PerfReports = startPerfReports({ serverUrl, build: import.meta.env.VITE_BUILD_ID, renderer: stage.renderer, world, touch: mobile.touch, tier: (): QualityName => mobile.quality.tier.name, graphics: (): GraphicsSettings => gameSettings.get().graphics, inPlay: (): boolean => playing && !elsewhere.replaced && !transition.blocking && !touch.lost && lobbyFlow?.active !== true, report: (events: readonly PlayerEventBody[]): void => tracker.report(events) });
  const debug: DebugHooks = attachDebug({ world, scene: stage.scene, renderer: stage.renderer, audio, sounds, camera, send });

  let playing: boolean = false;
  let lobbyFlow: LobbyFlow | null = null;
  let torchVersion: number = 0;
  let failed: boolean = false;
  let saveHeld: boolean = false;
  let watchCaptionView: WatchCaption | null = null;
  const duelWatch: DuelWatch | null = watching === null ? null : createDuelWatch({ watching, world, camera, lens: stage.camera, hud: element('hud', HTMLDivElement), pushFog: (by: number): void => stage.pushFog(by) });
  const rivalPlay: RivalPlay | null = watching === null ? createRivalPlay({ world, camera, lens: stage.camera, ...rivalViews(element('hud', HTMLDivElement), canvas), pushFog: (by: number): void => stage.pushFog(by), loadPilot: fetchRivalPilot, seed: rivalSeedSource(window.location.search, import.meta.env.DEV), warn: warnInConsole }) : null;
  let moment: Moment = NO_MOMENT;
  let dirty: boolean = false;
  let urgent: boolean = false;
  let sinceSave: number = 0;
  let last: number = performance.now();

  const persist = (): void => {
    if (watching !== null || hideout?.copy.remote() === true || (!dirty && !urgent) || saveHeld) return;
    dirty = !backend.save(toSave(world), { urgent });
    urgent = false;
    sinceSave = 0;
  };
  const saveNow = (): void => {
    persist();
    backend.flush();
  };

  const leavePlay = (): LobbyFlow | null => {
    overlayManager.send({ type: 'interrupt', cause: 'lobby' });
    ladder?.setPlaying(false);
    saveNow();
    perf.left();
    playing = false;
    markPlaying(document.body, false);
    quietBeds();
    releaseHeld();
    enter.textContent = enterLabel(true);
    titleBar.current = world.player.bar;
    drawTitleKeys();
    return lobbyFlow;
  };
  const wearWhatIsHeld = (): void => {
    loadNeeds(loader, content, dresser, library, needsFor(world.player.equipped, world.player.hero, world.player.appearance), loadGate)
      .then((): void => actors.refreshWear(world))
      .catch((error: unknown): void => {
        warnInConsole(`Loading what the hero wears failed: ${String(error)}`);
      });
  };
  const presentScene = (events: readonly WorldEvent[]): void => {
    tracker.world(events);
    actors.handle(events, world);
    effects.handle(events, world);
    overlays.handle(events, world);
    glitches.handle(events);
    for (const event of events) playEvent(event);
    if (effects.takeMoment()) moment = startMoment(moment, performance.now() / 1000);
    if (changesSave(events)) {
      dirty = true;
      wantCarried();
    }
    if (events.some((event: WorldEvent): boolean => event.type === 'character_changed')) wearWhatIsHeld();
    if (urgentEvents(events)) urgent = true;
  };
  const present = (events: readonly WorldEvent[]): void => {
    presentScene(events);
    hud.handleEvents(events);
  };
  const preloadNearZones = (): void => {
    if (!mobile.quality.tier.preloadNearZones) return;
    const origin: ZoneView = zoneView;
    preloadZones(loader, content, nearZonesOf(world), loadGate, (): boolean => zoneView === origin).catch((error: unknown): void => {
      warnInConsole(`Preloading the next zones failed: ${String(error)}`);
    });
  };
  const nearZonesPaced: LatestPaced = latestPaced(browserPacer(), GAME.nearPrepMs);
  const prepareNearZones = (): void => void nearZonesPaced(prepareZonesWork(content, nearZonesOf(world)));

  const showZone = async (events: readonly WorldEvent[]): Promise<BuiltZone> => {
    presentScene(events);
    effects.clear();
    particles.clear();
    markers.dispose();
    lifePlayback.stopGate();
    zoneView.dispose();
    rivalPlay?.enter();
    const characters = Promise.all(world.heroes.map((hero: PlayerState): Promise<void> => loadNeeds(loader, content, dresser, library, needsFor(hero.equipped, hero.hero, hero.appearance), loadGate))).catch((error: unknown): void => {
      warnInConsole(`Loading the characters of ${world.zone.id} failed: ${String(error)}`);
    });
    const bodiesIn: Promise<void> = waitWithin(Promise.all([actors.raise(world), characters]), createBrowserTimers(), WARM_UP.bodiesWaitMs);
    zoneView = await buildZoneView(loader, content, world.zone, stage.scene, mobile.quality.tier.name, stage.renderer);
    const kept = keptZonesOf(world, mobile.quality.tier.releaseOtherZones);
    releaseOtherZones(content, kept.size === 0 ? new Set([world.zone]) : kept);
    keepZones(world.zone, kept);
    preloadNearZones();
    markers = createPlaceMarkers(stage.scene, loader, content, world.zone, world);
    const markersReady: Promise<void> = settledMarkers(markers, warnInConsole);
    stage.setAmbience(world.zone.ambience);
    stage.setOpeningEdgeAntialias(0);
    stage.setHeroLight(world.zone.heroLight);
    applyWeather(world.zone);
    zoneView.setGraphics(gameSettings.preset());
    effects.setTorches(zoneView.flames);
    torchVersion = zoneView.lightsVersion;
    await warmUpWithin(stage, stage.scene, stage.camera, [...actors.standIns(world.zone), ...loot.standIns(world), ...rain.standIns()], createBrowserTimers(), mobile.quality.tier.zoneWaitMs, Promise.all([zoneView.ready, markersReady]).then((): void => undefined), warmupPacer(browserPacer(), stage.gpu));
    prepareNearZones();
    startZoneAmbience();
    glitches.refresh();
    camera.snap(world.player.pos.x, world.player.pos.z, standLift(world.zone, world.content.props, world.player.pos.x, world.player.pos.z));
    stage.follow(world.player.pos.x, world.player.pos.z, world.zone.floorHeight + standLift(world.zone, world.content.props, world.player.pos.x, world.player.pos.z), 0);
    const hideWarm: () => void = effects.showWarm(world.player.pos.x, world.player.pos.z);
    stage.render();
    hideWarm();
    queue.length = 0;
    moment = NO_MOMENT;
    saveHeld = false;
    persist();
    return { ready: bodiesIn };
  };

  const transition: ZoneTransition = createZoneTransition({
    veil: createVeil(element('fade', HTMLDivElement)),
    timers: createBrowserTimers(),
    now: (): number => performance.now(),
    onReport: (report: TransitionReport): void => {
      if (import.meta.env.DEV) noteInConsole(describeTransition(report));
    },
    onError: (error: unknown): void => {
    failed = true;
    playing = false;
    markPlaying(document.body, false);
    statusLine.show(unbuiltZoneLine(world.zone.name, error));
    status.classList.remove('quiet');
    placeLine.show(world.zone.name);
    enter.textContent = reloadLabel();
    reset.hidden = true;
    ladder?.setPlaying(false);
    title.classList.remove('gone');
    },
  });

  const pace: FramePace = createFramePace(mobile.quality.tier.frameRate);
  mobile.quality.subscribe((tier: QualityTier): void => {
    pace.setRate(tier.frameRate);
    renderScale.pace(tier.frameRate);
  });
  const frame = (now: number): void => {
    if (!pace.due(now)) return;
    const interval: number = last > 0 ? now - last : 0;
    const dt: number = Math.min(GAME.maxFrame, Math.max(0, (now - last) / 1000));
    if (last > 0) transition.frame(now - last);
    last = now;
    let events: WorldEvent[] = [];
    const worldDt: number = dt * momentScale(moment, now / 1000);
    const queuedAtStart: number = stage.gpuQueued();
    const gate: FrameGate = frameGate({ playing, blocking: transition.blocking, lost: touch.lost || elsewhere.replaced, menuOpen: pauseMenu.isOpen, hidden: (HOST.pauseWhenHidden && document.hidden) || portal.paused(), presenting: transition.presenting, covered: lobbyFlow?.active === true, gpuQueued: queuedAtStart });
    if (gate.present && !hud.coversScene()) {
      overlays.readHud(dt);
      objectiveMarker.readHud(dt);
    }
    const collected: Command[] = gate.collect ? [...input.collect(dt), ...touch.collect(dt)] : [];
    if (gate.queue && watching === null) {
      queue.push(...collected);
      for (const command of collected) tracker.command(command);
    }
    if (gate.step) {
      keeper.stepped();
      if (watching !== null) {
        events = watchTicks(watching, worldDt);
        watchCaptionView?.show(watchCaption(watching));
      } else if (hideout?.copy.drives() === true) events = hideout.copy.step(world, queue);
      else {
        let remaining: number = worldDt;
        while (remaining > 1e-5 && !events.some((event: WorldEvent): boolean => event.type === 'zone_changed')) {
          const step: number = Math.min(MAX_STEP, remaining);
          const stepped: WorldEvent[] = stepWorld(world, [...queue.splice(0, queue.length), ...(rivalPlay?.commands(step) ?? [])], step, { now: Date.now(), loot: gameSettings.get().loot, steerPorter });
          rivalPlay?.heard(stepped);
          events = events.concat(stepped);
          remaining -= step;
        }
      }
    }
    debug.record(events);
    hideout?.frame(dt, playing, world, gate.present, events);
    if (watching === null && hideout?.copy.remote() !== true && minter?.pump(world) === true) urgent = true;
    if (events.some((event: WorldEvent): boolean => event.type === 'zone_changed')) {
      if (watching === null) void portal.adBreak?.('travel');
      const held: WorldEvent[] = events;
      saveHeld = true;
      transition.begin((): Promise<BuiltZone> => showZone(held), veilColour(content.zones, held), (): void => hud.handleEvents(held));
    } else {
      present(events);
    }

    const presentNow: boolean = gate.present && transition.presenting;
    if (!presentNow) lifePlayback.stopGate();
    if (presentNow) {
      const simDt: number = gate.step ? worldDt : 0;
      const fxWorld: World = hideout?.fxWorld(world) ?? world;
      actors.sync(simDt, world, input.hoveredId, fxWorld);
      loot.sync(world, hideout?.drops());
      opening.update();
      stage.setOpeningEdgeAntialias(opening.wakeMist);
      journalCount?.update();
      const aim: GroundSpot = duelWatch?.aim(dt) ?? rivalPlay?.aim(dt) ?? world.player.pos;
      const cutAim: boolean = events.some((event: WorldEvent): boolean => (event.type === 'blink' && event.actorId === world.player.id) || (event.type === 'player_respawn' && event.hero === world.player.id) || (event.type === 'portal' && event.stage === 'arrived'));
      camera.update(dt, aim.x, aim.z, standLift(world.zone, world.content.props, aim.x, aim.z), aim !== world.player.pos ? 'framing' : cutAim ? 'step' : 'motion', horizons(world.zone).length > 0);
      duelWatch?.show();
      rivalPlay?.show(!transition.blocking);
      effects.update(worldDt, fxWorld);
      ward.update(dt, world);
      stage.follow(aim.x, aim.z, world.zone.floorHeight + standLift(world.zone, world.content.props, aim.x, aim.z), dt);
      setCutawayCompany(cutawayCompany({ x: world.player.pos.x, z: world.player.pos.z, floor: 0 }, world.monsters, (x: number, z: number): number => world.zone.floorHeight + standLift(world.zone, world.content.props, x, z)));
      if (!hud.coversScene()) overlays.update(dt, world, input.hoveredId, hideout?.tags(), hideout?.drops());
      weather.update(dt, world.player.pos.x, world.player.pos.z, glitchSettings.get().reduceFlashes);
      rain.update(dt, world.player.pos.x, world.player.pos.z, weather.flash, zoneView);
      zoneView.update(now / 1000, dt, world, { look: input.look, figure: figureGauge.measure(actors.hero(), now / 1000), flash: weather.flash, wakeMist: opening.wakeMist, wind: rain.wind });
      lifePlayback.play(zoneView.takeLifeEvents());
      if (document.hidden || dt <= 0) lifePlayback.stopGate();
      if (zoneView.lightsVersion !== torchVersion) {
        torchVersion = zoneView.lightsVersion;
        effects.setTorches(zoneView.flames);
      }
      const kick: number = markers.update(dt, now / 1000, world);
      if (kick > 0) camera.addTrauma(kick);
      if (!hud.coversScene()) objectiveMarker.update(dt, now / 1000, world);
      stage.setFlash(weather.light);
      minimap.update(dt);
    }
    audio.setMuffled(insideAwakeMoment(world));
    audio.setHeld(portal.paused());
    updateAudio(dt);
    particles.update(worldDt);
    hud.update(dt, transition.blocking ? 'veiled' : 'shown');
    touch.update();
    ladder?.noteLevel(world.player.level);
    if (watching === null) launch.update(world, dt, gate.queue);
    hurtVignette.show(effects.hurt);
    if (presentNow) glitches.update(now / 1000, dt, gate.queue && !transition.blocking ? worldDt : 0);
    perf.frame(now);
    portal.gameplay(gate.queue && lobbyFlow?.active !== true, stoppedAtBreak({ playing, blocking: transition.blocking, lost: touch.lost || elsewhere.replaced, menuOpen: pauseMenu.isOpen, covered: lobbyFlow?.active === true }));
    tracker.frame(now, playing && !elsewhere.replaced && !transition.blocking && lobbyFlow?.active !== true && document.visibilityState === 'visible');
    if (!portal.paused() && lobbyFlow?.render(dt) !== true && gate.draw && !hud.coversScene()) {
      perf.beforeRender(now);
      stage.render();
      perf.afterRender();
      const adaptive: boolean = (gameSettings.get().graphics.display?.resolution ?? 'auto') === 'auto';
      const moved: boolean = renderScale.fit(adaptive ? stage.renderer.getPixelRatio() : 1);
      if (adaptive && ((!transition.blocking && renderScale.observe({ intervalMs: interval, workMs: performance.now() - now, gpuQueued: queuedAtStart })) || moved)) stage.setRenderScale(renderScale.scale);
    }
    sinceSave += dt;
    if (urgent || sinceSave > GAME.saveEvery) persist();
  };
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
    inPlay: (): boolean => playing && !elsewhere.replaced && !transition.blocking && !touch.lost && lobbyFlow?.active !== true,
    hidden: (): void => { lifePlayback.stopGate(); saveNow(); },
    resumed: (): void => void (last = performance.now()),
    noted: (effect: WatchEffect): void => {
      if (effect !== 'clear') perf.note(effect);
    },
  });
  const bootWarm: Promise<void> = warmUpWithin(stage, stage.scene, stage.camera, [...actors.standIns(world.zone), ...loot.standIns(world), ...rain.standIns()], createBrowserTimers(), mobile.quality.tier.entryWaitMs, Promise.all([zoneView.ready, settledMarkers(markers, warnInConsole)]).then((): void => undefined), warmupPacer(browserPacer(), stage.gpu, (): boolean => lobbyFlow?.steered() === true));
  const onTitle = (): boolean => !playing && !transition.blocking && lobbyFlow?.active !== true;
  void bootWarm.then((): Promise<void> => (onTitle() ? waitWithin(stage.compileFrame(), createBrowserTimers(), WARM_UP.compileWaitMs) : Promise.resolve())).then((): Promise<void> => primePaced(stage, browserPacer())).then((): void => (onTitle() ? stage.render() : undefined));
  const loadTheRest = async (): Promise<void> => {
    const pacer: FramePacer = heldWhile(gpuPaced(browserPacer(), stage.gpu), (): boolean => lobbyFlow?.steered() === true);
    await loadRemainingCharacters(loader, content, dresser, library, { timers: createBrowserTimers(), warn: warnInConsole }, loadGate);
    actors.refreshWear(world);
    await warmUp(stage, stage.scene, stage.camera, [...loot.standIns(world), ...(await loot.dropStandIns(world, pacer))], null, pacer);
    if (onTitle()) hud.warm();
  };
  wantCarried();

  status.classList.remove('failed');
  if (backend.freshStart()) statusLine.show(titleNotice('freshStart'));
  else if (backend.setAside()) statusLine.show(titleNotice('setAside'));
  else status.classList.add('quiet');
  const titleLoader: HTMLDivElement = element('title-loader', HTMLDivElement);
  prepareNearZones();
  await untilCycleEnds(titleLoader);
  titleLoader.classList.add('done');
  followSync(backend, showSync, readServerUrl(serverUrl).kind === 'ok');
  const setBusy = (busy: boolean): void => {
    enter.disabled = busy;
    reset.disabled = busy;
  };
  const keep = account === null ? null : startKeepPrompt({ account, world, hud: element('hud', HTMLDivElement), lobby: element('lobby', HTMLDivElement), store: createBrowserStore(), setBusy, save: saveNow, cloud: (): boolean => backend.state() === 'cloud', inPlay: (): boolean => playing && !pauseMenu.isOpen && !transition.blocking, toTitle: (): void => void (playing ? leavePlay() : lobbyFlow)?.toTitle() });
  enter.disabled = false;
  if (mobile.quality.tier.backgroundInPlay) {
    window.setTimeout((): void => whenIdle((): void => void loadTheRest().catch((error: unknown): void => warnInConsole(`Loading the remaining characters failed: ${String(error)}`))), GAME.titleArrivalMs);
  }
  enter.textContent = enterLabel(save !== null);
  reset.hidden = true;
  title.classList.add('ready');
  launch.note('title_ready');
  portal.ready();
  const begin = (): void => {
    dirty = true;
    title.classList.add('gone');
    launch.note('pressed_enter');
    tracker.entered();
    playing = true;
    markPlaying(document.body, true);
    ladder?.setPlaying(true);
    unlockAudio();
    playUi('title_gone');
    startZoneAmbience();
    preloadNearZones();
  };
  wireTitleKeys(title, enter);
  wireHudAway(document.body, element('hud', HTMLDivElement));
  const switcher = createCharacterSwitch({ content, world, backend, store: createBrowserStore(), pick, queue, titleBar, rereads: [resetCreator, drawTitleKeys, (): void => launch.rereadPlayed(), (): void => hud.rereadCharacter(), (): void => opening.rereadCharacter(), (): void => minter?.forget(), (): void => keep?.rereadLevel(), wantCarried, (): void => void lobby?.feed.refresh(true)], forget: (known: boolean): void => { entered = known; heroName = null; dirty = false; urgent = false; enter.textContent = enterLabel(known); figureGauge = createFigureGauge(figureJoints(content.rigs.get(heroRig(content, world.player.hero))?.bodyParts ?? {})); }, dress: (hero: string): Promise<void> => loadNeeds(loader, content, dresser, library, needsFor(world.player.equipped, hero, world.player.appearance), loadGate), rebuild: (): Promise<BuiltZone> => showZone([]) });
  const startOver = wireStartOver({ reset, enter, watching: watching !== null, prepare: (): void => {
    dirty = false;
    createHintStore(createBrowserStore()).clear();
    launch.forgetPlayed();
    hushBeds();
  }, erase: (): Promise<void> => backend.reset(), fade: fadePageOut, reload: reloadPage });
  const flow: LobbyFlow = createLobbyFlow({ entered: (): boolean => entered, warmPacer: gpuPaced(browserPacer(), stage.gpu), tier: (): QualityName => mobile.quality.tier.name, restore: (): void => stage.resize(), showFps: (): boolean => gameSettings.get().graphics.showFps, qualityTier, root: element('lobby', HTMLDivElement), veil: element('lobby-veil', HTMLDivElement), title, hud: element('hud', HTMLDivElement), renderer: stage.renderer, content, library, loader, lobby, look, creator, view: (): SheetView => ({ name: heroName ?? readHeroName(createBrowserStore()), hero: lobbyHero(content, world.player, world.zone.name, readPlayed(createBrowserStore().read(PLAYED_KEY))), known: entered, heroes: pick.choice() }), enterColour: (): string => firstWake(world) ? WAKE_VEIL : world.zone.ambience.background, begin: (): void => {
    entered = true;
    begin();
  }, ready: (): Promise<void> => Promise.all([effects.ready, bootWarm, switcher.ready()]).then((): void => undefined), startOver: (): void => void startOver(), characters: { serverUrl, persist: (): void => { launch.keepPlayed(); persist(); }, hold: (held: boolean): void => void (saveHeld = held), flush: (): void => backend.flush(), retire: (): void => backend.retire(), switched: (): Promise<void> => switcher.switched(), level: (): number | null => (entered ? world.player.level : null), hero: (): string | null => pick.chosen }, chooseHero: (id: string): void => void pick.choose(id), previewHero: (id: string | null): void => void pick.preview(id), openSettings: (): void => pauseMenu.open('graphics'), openFeedback: launch.feedback, bed: lobbyBed });
  lobbyFlow = flow;
  window.setTimeout((): void => whenIdle((): void => void flow.warm()), GAME.titleArrivalMs);
  const openLobby = (): void => afterBreak(portal, 'start', (): void => void flow.open());
  if (watching !== null) {
    watchCaptionView = createWatchCaption(duelWatch?.captionHolder ?? element('hud', HTMLDivElement));
    entered = true;
    begin();
  }
  wireEnter({ enter, begin: openLobby, failed: (): boolean => failed, straight: (): boolean => flow.straight(), step: createNameStep({ card: enter.parentElement ?? title, enter, lobby, fresh: save === null, store: createBrowserStore(), body: (): ReturnType<HeroPick['body']> => pick.body(), suggester: createBrowserSuggester(serverUrl), begin: openLobby, account: (): Promise<boolean> => backend.account() }) });
}

document.documentElement.dataset['boot'] = RETRY.started;
runStart((): Promise<void> => storageReady().then(start), (): void => {
  titleLines.current?.freeze();
});
