import { createPointedItems } from './hud/pointed-items.ts';
import { readLocaleId } from './locale/locales.ts';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { SupporterTier } from '../sim/content/supporter.ts';
import { heroRig } from '../sim/hero.ts';
import { carriedPictures, goodsPictures } from '../sim/pictures.ts';
import type { Command, GroundItem, ItemInstance, World } from '../sim/world/types.ts';
import { ARRIVAL_QUIET, quietAfter } from './arrival-quiet.ts';
import { startAuction } from './auction/auction-start.ts';
import { voiceAudible } from './audio/settings.ts';
import { element } from './dom-element.ts';
import type { GameAudio } from './game-audio.ts';
import type { GameServices } from './game-services.ts';
import type { GlitchSettingsStore } from './glitch/glitch-settings.ts';
import { createGlitchSettings } from './glitch/glitch-settings.ts';
import { reloadPage } from './gpu-release.ts';
import type { Hideout } from './hideout/hideout.ts';
import { startHideout } from './hideout/hideout.ts';
import type { Hud, HudApi } from './hud/hud-api.ts';
import { createHud } from './hud/hud.ts';
import type { PauseMenu, PrivacyControls } from './hud/pause-menu.ts';
import { createPauseMenu } from './hud/pause-menu.ts';
import { readServerUrl } from './backend/server-url.ts';
import { LINK_SET } from './launch/link-set.ts';
import { createBrowserJournalCountClient } from './journal-count/browser-journal-count.ts';
import { loadCountLines } from './journal-count/count-lines.ts';
import type { JournalCount } from './journal-count/journal-count.ts';
import { createJournalCount } from './journal-count/journal-count.ts';
import { fadePageOut } from './landing/leave.ts';
import type { GameBoard } from './lobby/game-board.ts';
import { mountGameBoard } from './lobby/game-board.ts';
import type { HeroSelection } from './lobby/hero-selection.ts';
import type { MapCharacter } from './minimap/marks.ts';
import type { Minimap } from './minimap/minimap.ts';
import { createMinimap } from './minimap/minimap.ts';
import type { ObjectiveMarker } from './objective/objective-marker.ts';
import { createObjectiveMarker } from './objective/objective-marker.ts';
import { createPlayOverlays } from './play-overlays.ts';
import type { PlaySession } from './play-session.ts';
import { startProfile } from './profile/profile-start.ts';
import type { Actors } from './render/actors.ts';
import type { CharacterLibrary, Dresser } from './render/character-loader.ts';
import { fightNear } from './render/fight-near.ts';
import { createGearTryOn } from './render/gear-try-on.ts';
import type { IsoCamera } from './render/iso-camera.ts';
import { startItemPictures } from './render/item-pictures-start.ts';
import { createSkillPreview } from './render/skill-preview.ts';
import { createSpeakerStudio } from './render/speaker-studio.ts';
import type { MomentEffects } from './render/moment-effects.ts';
import type { PortalLook } from './render/portal-look.ts';
import { patronRollFrom } from './hud/patron-roll.ts';
import type { Overlays } from './render/overlays.ts';
import type { TurnGate } from './render/paced-work.ts';
import type { ParticleSystem } from './render/particles.ts';
import { cameraSight } from './render/sight.ts';
import type { Stage } from './render/stage.ts';
import { bodyPreparer } from './render/visitor-bodies.ts';
import type { WayLight } from './render/way-light.ts';
import type { SaveKeeper } from './save-keeper.ts';
import type { SettingsSection } from './settings/settings.ts';
import { companyVoice } from './shade/company-voice.ts';
import { createBrowserStore } from './storage.ts';
import type { TitleBoot } from './title-boot.ts';
import { travelAhead } from './travel-ahead.ts';
import type { ZoneStage } from './zone-stage.ts';

type ItemPictures = ReturnType<typeof startItemPictures>;
type CompanyVoice = ReturnType<typeof companyVoice>;

export interface PlayHudParts {
  readonly boot: TitleBoot;
  readonly services: GameServices;
  readonly selection: HeroSelection;
  readonly sound: GameAudio;
  readonly session: PlaySession;
  readonly world: World;
  readonly serverUrl: string | undefined;
  readonly stage: Stage;
  readonly camera: IsoCamera;
  readonly loader: GLTFLoader;
  readonly dresser: Dresser;
  readonly library: CharacterLibrary;
  readonly loadGate: TurnGate;
  readonly actors: Actors;
  readonly effects: MomentEffects;
  readonly particles: ParticleSystem;
  readonly zones: Pick<ZoneStage, 'wayLight'>;
  readonly send: (command: Command) => void;
  readonly saves: () => SaveKeeper;
  readonly readBook: (item: ItemInstance) => void;
  readonly toLobby: () => void;
}

export interface PlayHud {
  readonly pictures: ItemPictures;
  readonly wantCarried: () => void;
  readonly glitchSettings: GlitchSettingsStore;
  readonly pauseMenu: PauseMenu;
  readonly qualityTier: () => string;
  readonly hud: Hud;
  readonly overlays: Overlays;
  readonly hideout: Hideout | null;
  readonly objectiveMarker: ObjectiveMarker;
  readonly ladder: GameBoard | null;
  readonly minimap: Minimap;
}

const hudRoot = (): HTMLDivElement => element('hud', HTMLDivElement);

function pauseMenuFor(parts: PlayHudParts, glitches: GlitchSettingsStore): PauseMenu {
  const { boot, services, sound } = parts;
  return createPauseMenu(hudRoot(), {
    touch: boot.mobile.touch,
    overlays: boot.overlayManager,
    settings: services.gameSettings,
    rarities: services.content.rarities,
    glitches,
    audio: sound.controls,
    soundHealth: sound.audio.health,
    feedback: boot.launch.feedback,
    support: readServerUrl(parts.serverUrl).kind === 'ok' ? LINK_SET.support : null,
    language: services.language((): void => {
      parts.saves().saveNow();
      void fadePageOut().then(reloadPage);
    }),
    onOpen: (): void => sound.playUi('panel_open'),
    onClose: (): void => sound.playUi('panel_close'),
    life: (): number => parts.world.player.life,
    onTitle: parts.toLobby,
  });
}

interface HudApiParts {
  readonly pictures: ItemPictures;
  readonly pauseMenu: PauseMenu;
  readonly qualityTier: () => string;
  readonly hideout: () => Hideout | null;
}

function hudApiFor(parts: PlayHudParts, { pictures, pauseMenu, qualityTier, hideout }: HudApiParts): HudApi {
  const { boot, services, sound, world, send, stage, serverUrl } = parts;
  const { content, backend, minter } = services;
  return {
    world,
    send,
    itemImage: (item: ItemInstance): string | null => pictures.items.image(item),
    gearStudio: createGearTryOn(world, parts, pictures.preview),
    skillPreview: createSkillPreview(world, parts.library, parts.loader, parts.dresser, pictures.preview),
    skillComparison: createSkillPreview(world, parts.library, parts.loader, parts.dresser, pictures.preview),
    unverified: (item: ItemInstance): boolean => minter?.unverified(world, item) ?? false,
    audio: sound.controls,
    settings: services.gameSettings,
    openSettings: (section: SettingsSection): void => pauseMenu.open(section),
    feedback: boot.launch.feedback,
    playUi: sound.playUi,
    playCoins: sound.playCoins,
    voice: sound.voice,
    speakerStudio: createSpeakerStudio(content, parts, pictures.preview, sound.audio),
    readBook: parts.readBook,
    touch: boot.mobile.touch,
    qualityTier: (): string => `${qualityTier()} · ${stage.graphicsInfo()}`,
    overlays: boot.overlayManager,
    auction: startAuction({
      content,
      serverUrl,
      backend,
      world,
      send,
      save: (): void => parts.saves().saveNow(),
      unverified: (item: ItemInstance): boolean => minter?.unverified(world, item) ?? true,
    }),
    patrons: patronRollFrom(serverUrl),
    supporterTier: (): SupporterTier | null => hideout()?.supporterTier() ?? null,
    pointed: createPointedItems(),
    linkItem: (item: ItemInstance): boolean => hideout()?.linkItem(item) ?? false,
    prepareTravel: travelAhead(content),
  };
}

function calloutFor(parts: PlayHudParts, pauseMenu: PauseMenu, hud: Hud): CompanyVoice {
  const { controls, audio, speakAt } = parts.sound;
  const audible = (): boolean => {
    if (!parts.session.playing || document.hidden || pauseMenu.isOpen || hud.coversScene()) return false;
    return voiceAudible(controls.get()) && audio.speaking().length === 0;
  };
  return companyVoice({
    language: readLocaleId(document.documentElement.lang) ?? 'en',
    server: parts.serverUrl,
    fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init),
    speak: speakAt,
    audible,
  });
}

function overlaysFor(parts: PlayHudParts, hud: Hud, callout: CompanyVoice, hideout: () => Hideout | null, itemImage: HudApi['itemImage']): Overlays {
  return createPlayOverlays({
    callout,
    world: parts.world,
    camera: parts.camera,
    gameSettings: parts.services.gameSettings,
    actors: parts.actors,
    hud,
    itemImage,
    send: parts.send,
    clickMarker: (x: number, z: number, hostile: boolean): void => parts.effects.clickMarker(x, z, hostile),
    wayLight: (): WayLight | null => parts.zones.wayLight(parts.world),
    dropAt: (id: number): GroundItem | null => hideout()?.dropAt(id) ?? null,
    pickupDrop: (id: number): boolean => hideout()?.pickupDrop(id) ?? false,
  });
}

function hideoutFor(parts: PlayHudParts, hud: Hud, hudApi: HudApi, pauseMenu: PauseMenu): Hideout | null {
  const { services, sound, stage, actors } = parts;
  const { backend, lobby } = services;
  return startHideout(parts.serverUrl, {
    controls: sound.controls,
    emote: actors.emote,
    scene: stage.scene,
    library: parts.library,
    content: services.content,
    feather: stage.sceneSamples > 0,
    camera: parts.camera,
    labels: element('overlays', HTMLDivElement),
    hud: hudRoot(),
    loader: parts.loader,
    dresser: parts.dresser,
    gate: parts.loadGate,
    prepareBody: bodyPreparer(stage),
    sight: cameraSight(stage.camera),
    screen: hud,
    send: parts.send,
    sync: (): Promise<void> => {
      const saves: SaveKeeper = parts.saves();
      saves.changed();
      saves.saveNow();
      return backend.sync();
    },
    copySave: async (): Promise<boolean> => {
      const saves: SaveKeeper = parts.saves();
      if (saves.held) return false;
      saves.changed();
      saves.hurry();
      saves.saveNow();
      await backend.sync();
      return backend.settled();
    },
    reload: reloadPage,
    openProfile: lobby === null ? null : (name: string): void => lobby.profiles.open(name),
    speak: sound.speakAt,
    headRiseOf: (id: number, dt: number): number => actors.headRiseOf(id, dt),
    effects: parts.effects,
    dressPortal: (look: PortalLook): void => parts.effects.dressPortal(look),
    particles: parts.particles,
    build: import.meta.env.VITE_BUILD_ID,
    ...(hudApi.pointed === undefined ? {} : { pointed: hudApi.pointed }),
    onAuctionSold: (): void => hudApi.auction?.refresh(),
    attachPrivacy: (privacy: PrivacyControls): void => pauseMenu.attachPrivacy(privacy),
  });
}

function ladderFor(parts: PlayHudParts): GameBoard | null {
  const { lobby, gameSettings } = parts.services;
  if (lobby === null) return null;
  return mountGameBoard(hudRoot(), lobby, {
    isToggleKey: (code: string): boolean => gameSettings.keys().actionOf(code) === 'ladder',
    overlays: parts.boot.overlayManager,
  });
}

function minimapFor(parts: PlayHudParts, hideout: Hideout | null): Minimap {
  return createMinimap(hudRoot(), {
    world: parts.world,
    touch: parts.boot.mobile.touch,
    send: parts.send,
    clickMarker: (x: number, z: number, hostile: boolean): void => parts.effects.clickMarker(x, z, hostile),
    isToggleKey: (code: string): boolean => parts.services.gameSettings.keys().actionOf(code) === 'minimap',
    characters: (): readonly MapCharacter[] => hideout?.characters() ?? [],
  });
}

export function createPlayHud(parts: PlayHudParts): PlayHud {
  const { boot, services, world, stage, library } = parts;
  const { content, gameSettings } = services;
  const pictures: ItemPictures = startItemPictures({
    content,
    library,
    loader: parts.loader,
    dresser: parts.dresser,
    hero: (): string => parts.selection.pick.chosen,
    refresh: (): void => {
      hud.refreshItems();
      profilePanel?.refreshItems();
    },
    busy: (): boolean => fightNear(world),
    arriving: quietAfter((): boolean => parts.session.arriving || world.wake !== null, ARRIVAL_QUIET.afterMs, (): number => performance.now()),
  });
  const glitchSettings: GlitchSettingsStore = createGlitchSettings(createBrowserStore());
  const pauseMenu: PauseMenu = pauseMenuFor(parts, glitchSettings);
  const qualityTier = (): string => {
    const tier: string = boot.mobile.quality.tier.name;
    const { quality } = gameSettings.get().graphics;
    return tier === 'desktop' ? quality : `${quality} ${tier}`;
  };
  const currentHideout = (): Hideout | null => hideout;
  const hudApi: HudApi = hudApiFor(parts, { pictures, pauseMenu, qualityTier, hideout: currentHideout });
  const hud: Hud = createHud(hudRoot(), element('overlays', HTMLDivElement), hudApi);
  const profilePanel = startProfile(services.lobby, { api: hudApi, content, pictures, hosts: { play: hudRoot(), lobby: element('lobby', HTMLDivElement) } });
  const overlays: Overlays = overlaysFor(parts, hud, calloutFor(parts, pauseMenu, hud), currentHideout, (item: ItemInstance): string | null => hudApi.itemImage(item));
  const hideout: Hideout | null = hideoutFor(parts, hud, hudApi, pauseMenu);
  const objectiveMarker: ObjectiveMarker = createObjectiveMarker(stage.scene, parts.camera, hudRoot(), hud.targets, overlays.itemNameRects);
  const ladder: GameBoard | null = ladderFor(parts);
  return {
    pictures,
    wantCarried: (): void => {
      if (boot.mobile.quality.tier.name === 'mobile') return;
      const rig: string = heroRig(content, parts.selection.pick.chosen);
      pictures.items.want([...carriedPictures(content, world.player, rig), ...goodsPictures(content, rig)]);
    },
    glitchSettings,
    pauseMenu,
    qualityTier,
    hud,
    overlays,
    hideout,
    objectiveMarker,
    ladder,
    minimap: minimapFor(parts, hideout),
  };
}

export interface JournalParts {
  readonly world: World;
  readonly serverUrl: string | undefined;
  readonly session: PlaySession;
  readonly pauseMenu: PauseMenu;
}

export function startJournalCount({ world, serverUrl, session, pauseMenu }: JournalParts): JournalCount | null {
  const client = createBrowserJournalCountClient(serverUrl);
  if (client === null) return null;
  return createJournalCount({
    world,
    hud: hudRoot(),
    client,
    lines: loadCountLines(),
    store: createBrowserStore(),
    onScreen: (): boolean => session.playing && !pauseMenu.isOpen,
  });
}
