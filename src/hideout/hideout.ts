import type { AudioControls } from '../audio/settings.ts';
import { voiceChat } from './voice-chat.ts';
import { localEmote, type PlayEmote } from './local-emote.ts';
import { loadedHeroRig } from '../render/character-library.ts';
import type { Scene } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content } from '../../sim/content/types.ts';
import type { SupporterTier } from '../../sim/content/supporter.ts';
import { itemName, rarityOf } from '../../sim/items.ts';
import type { CharacterNeeds } from '../../sim/wear.ts';
import type { Command, GroundItem, ItemInstance, World, WorldEvent } from '../../sim/world/types.ts';
import { createBrowserHideoutServer } from '../backend/browser.ts';
import type { HideoutServer } from '../backend/browser.ts';
import type { Timers } from '../backend/backend.ts';
import { othersFloor } from './hideout-floor.ts';
import { createWayfarerTrip } from './wayfarer-trip.ts';
import type { WayfarerTrip } from './wayfarer-trip.ts';
import type { LiveEvent, Stand } from '../backend/live.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import { LIVE_ZONE } from '../backend/live-protocol.ts';
import type { CharacterLibrary, Dresser } from '../render/character-loader.ts';
import type { TurnGate } from '../render/paced-work.ts';
import { loadNeedsPaced } from '../render/character-loader.ts';
import type { InputHooks } from '../input.ts';
import type { IsoCamera } from '../render/iso-camera.ts';
import type { FloorAt, Others } from '../render/others.ts';
import { createOthers } from '../render/others.ts';
import type { Effects } from '../render/effects.ts';
import { watchMotion } from '../render/effect-kit.ts';
import type { MotionWatch } from '../render/effect-kit.ts';
import type { OtherFx } from '../render/other-fx.ts';
import type { PortalLook } from '../render/portal-look.ts';
import { createSupporterView } from './supporter-view.ts';
import type { SupporterView } from './supporter-view.ts';
import { createOtherFx } from '../render/other-fx.ts';
import type { ParticleSystem } from '../render/particles.ts';
import { captureHideoutFx, createFxCaptureState } from './fx-capture.ts';
import type { FxCaptureState } from './fx-capture.ts';
import { hideoutFxFrame } from './fx-protocol.ts';
import { createGestureClips, fetchGestureClip } from '../render/gesture-clips.ts';
import type { Sight } from '../render/sight.ts';
import { createBrowserStore } from '../storage.ts';
import type { HideoutChat } from './hideout-chat.ts';
import { HIDEOUT_CHAT, startHideoutChat } from './hideout-chat.ts';
import { nameRoute } from './chat-names.ts';
import type { HideoutMenu } from './hideout-menu.ts';
import { startHideoutMenu, unblockedText } from './hideout-menu.ts';
import { blockText } from './blocks.ts';
import type { BlockResult } from '../backend/hideout-api.ts';
import type { FriendResult } from '../backend/api.ts';
import type { FriendsState } from './friends.ts';
import type { Hud } from '../hud/hud-api.ts';
import type { PlaceAdvice } from '../hud/tree-search.ts';
import type { UpdateNotice } from '../hud/update-notice.ts';
import { createUpdateNotice } from '../hud/update-notice.ts';
import type { PlayerTrade } from '../player-trade/trade-flow.ts';
import { createTradeFlow } from '../player-trade/trade-flow.ts';
import { tradeBusy } from '../player-trade/trade-model.ts';
import type { TradeItem } from '../player-trade/trade-protocol.ts';
import type { CopyFlow } from '../copy/copy-flow.ts';
import { createCopyFlow } from '../copy/copy-flow.ts';
import type { CopyGame } from '../copy/copy-game.ts';
import { startCopyGame } from '../copy/copy-game.ts';
import type { PartyFlow } from '../party/party-flow.ts';
import { createPartyFlow } from '../party/party-flow.ts';
import type { TeleportAsk, TeleportFlow, TeleportNotice } from '../party/teleport-flow.ts';
import { createTeleportFlow } from '../party/teleport-flow.ts';
import type { TeleportGoFrame } from '../party/teleport-protocol.ts';
import type { HideoutDrops } from './drops.ts';
import { createHideoutDrops } from './drops.ts';
import type { SocialToasts } from './social-toasts.ts';
import { createFoundNotes } from './found-note.ts';
import type { ItemShown } from '../hud/item-finder.ts';
import { createSocialToasts } from './social-toasts.ts';
import type { EmoteBar } from './emote-bar.ts';
import { createWayfarerItems } from './wayfarer-items.ts';
import type { WayfarerItems } from './wayfarer-items.ts';
import { createPointedItems } from '../hud/pointed-items.ts';
import type { PointedItems } from '../hud/pointed-items.ts';
import { createEmoteBar, EMOTE_BAR } from './emote-bar.ts';
import { LINK_SET } from '../launch/link-set.ts';
import { startFinderView } from '../party/finder-view.ts';
import { startFightTogether } from '../party/fight-together.ts';
import { startGroupOffers } from '../party/group-offer.ts';
import { startInviteJoin } from '../party/invite-join.ts';
import { createSessionStore } from '../party/invite-link.ts';
import { hudHidden, metOthers } from '../../sim/world/hud.ts';
import { readHeroName } from '../lobby/hero-name.ts';
import type { PrivacyControls } from '../social/privacy-page.ts';
import type { SocialFlow } from '../social/social-flow.ts';
import { createSocialFlow } from '../social/social-flow.ts';
import type { Person } from '../social/social-model.ts';
import type { SocialPanel } from '../social/social-panel.ts';
import type { PartyStanding } from '../party/party-model.ts';
import { inParty, partyStanding } from '../party/party-model.ts';
import type { OtherTarget } from '../render/others.ts';
import type { MapCharacter } from '../minimap/marks.ts';
import type { WorldTag } from '../render/world-tag.ts';
import type { BodyPreparer } from '../render/visitor-bodies.ts';
import type { Mutes } from './mute.ts';
import { createMutes } from './mute.ts';
import type { SpeechHeard } from '../audio/speech-mix.ts';
import type { Ground, ResidentVoice, VoicePhase } from './resident-voice.ts';
import { createResidentVoice } from './resident-voice.ts';
import { createVoicesSetting } from './voices-setting.ts';
import type { VoicesSetting } from './voices-setting.ts';
import { createUnvoicedNotes } from './unvoiced-note.ts';
import type { UnvoicedNotes } from './unvoiced-note.ts';
import { createPushToTalk } from './push-to-talk.ts';
import type { PushToTalk, TalkOutcome, TalkState } from './push-to-talk.ts';
import { browserRecognition, talkAvailable } from './speech-recognition.ts';
import { createTalkView } from './talk-view.ts';
import type { TalkView } from './talk-view.ts';
import type { OtherHead } from '../render/others.ts';
import { HEAD_TOP } from '../render/head-top.ts';
import { standLift } from '../render/terrain-lift.ts';
import type { Speaker, SpeechState, SpokenLine } from './speech.ts';
import { expire, heard, NO_SPEECH, say, shownBubbles, spokenOf, voiceEnded, voiceFailed, voiceStarted } from './speech.ts';
import type { BubbleHome, SpeechBubbles } from './speech-bubbles.ts';
import { createSpeechBubbles } from './speech-bubbles.ts';
import { t } from '../../sim/text/translate.ts';

export interface HideoutParts {
  readonly emote: PlayEmote;
  readonly scene: Scene;
  readonly library: CharacterLibrary;
  readonly content: Content;
  readonly feather: boolean;
  readonly camera: IsoCamera;
  readonly labels: HTMLElement;
  readonly hud: HTMLElement;
  readonly loader: GLTFLoader;
  readonly dresser: Dresser;
  readonly gate: TurnGate;
  readonly prepareBody: BodyPreparer;
  readonly sight: Sight;
  readonly screen: Pick<Hud, 'attachPlayerTrade' | 'attachParty' | 'attachSocial' | 'track' | 'showLinkedItem' | 'moveLinkedItem' | 'hideLinkedItem' | 'showPlaces' | 'showItem'>;
  readonly send: (command: Command) => void;
  readonly sync: () => Promise<void>;
  readonly copySave: () => Promise<boolean>;
  readonly reload: () => void;
  readonly openProfile: ((name: string) => void) | null;
  readonly controls: AudioControls;
  readonly speak: (audio: ArrayBuffer, heard: SpeechHeard) => Promise<void>;
  readonly headRiseOf: (actorId: number, dt: number) => number;
  readonly effects: Effects;
  readonly dressPortal: (look: PortalLook) => void;
  readonly particles: ParticleSystem;
  readonly build?: string | undefined;
  readonly pointed?: PointedItems;
  readonly onAuctionSold?: () => void;
  readonly attachPrivacy: (controls: PrivacyControls) => void;
}

export interface Hideout {
  frame(dt: number, playing: boolean, world: World, presenting: boolean, events?: readonly WorldEvent[]): void;
  fxWorld(world: World): World;
  playerAt(x: number, y: number): string | null;
  hoverPlayer(id: string | null): void;
  pressPlayer(id: string | null): boolean;
  characters(): readonly MapCharacter[];
  tags(): readonly WorldTag[];
  drops(): readonly GroundItem[];
  dropAt(groundId: number): GroundItem | null;
  dropItem(world: World, inventoryIndex: number): boolean;
  pickupDrop(groundId: number): boolean;
  linkItem(item: ItemInstance): boolean;
  supporterTier(): SupporterTier | null;
  readonly copy: CopyGame;
}

const WINDOW_TIMERS: Timers = {
  after: (ms: number, task: () => void): (() => void) => {
    const id: number = window.setTimeout(task, ms);
    return (): void => {
      window.clearTimeout(id);
    };
  },
};

export function startHideout(rawUrl: string | undefined, parts: HideoutParts): Hideout | null {
  const server: HideoutServer | null = createBrowserHideoutServer(rawUrl);
  if (server === null) return null;
  let current: World | null = null;
  const mutes: Mutes = createMutes(createBrowserStore());
  const party: PartyFlow = createPartyFlow({ live: server.live });
  const copy: CopyFlow = createCopyFlow({ live: server.live, inParty: (): boolean => inParty(party.state()), save: parts.copySave });
  const toasts: SocialToasts = createSocialToasts(parts.hud);
  parts.screen.track(toasts.element);
  const updateNotice: UpdateNotice = createUpdateNotice({ parent: parts.hud, localBuild: parts.build, sync: parts.sync, reload: parts.reload, timers: WINDOW_TIMERS, track: parts.screen.track });
  const emoteBar: EmoteBar = createEmoteBar({ root: parts.hud, events: window, supportUrl: LINK_SET.support });
  parts.screen.track(emoteBar.element);
  const linkedUids: Map<string, number> = new Map<string, number>();
  const tradeItemInstance = (item: TradeItem): ItemInstance => {
    let uid: number | undefined = linkedUids.get(item.id);
    if (uid === undefined) {
      uid = -2_000_000 - linkedUids.size;
      linkedUids.set(item.id, uid);
    }
    const made: ItemInstance = { uid, base: item.base, rarity: item.rarity, level: item.level, affixes: item.affixes, ledger: item.id };
    return item.unidentified === true ? { ...made, unidentified: true } : made;
  };
  const teleport: TeleportFlow = createTeleportFlow({ live: server.live });
  parts.screen.attachParty(party, copy, teleport);
  const zoneName = (zone: string): string | null => parts.content.zones.get(zone)?.name ?? null;
  teleport.onAsked((ask: TeleportAsk): void => {
    const place: string | null = ask.zone === null ? null : zoneName(ask.zone);
    const detail: string | undefined =
      ask.level !== null && place !== null
        ? t('Level {level} · {zone}', { level: ask.level, zone: place })
        : (place ?? (ask.level !== null ? t('Level {level}', { level: ask.level }) : undefined));
    toasts.ask({
      key: `tp-ask:${String(ask.id)}`,
      tone: 'teleport',
      title: t('{name} wants to teleport to you', { name: ask.from }),
      ...(detail === undefined ? {} : { detail }),
      expiresAt: ask.expiresAt,
      acceptLabel: t('Allow'),
      declineLabel: t('Decline'),
      onAccept: (): void => {
        teleport.answer(ask.id, true);
      },
      onDecline: (): void => {
        teleport.answer(ask.id, false);
      },
    });
  });
  teleport.onNote((notice: TeleportNotice): void => {
    toasts.note({ tone: notice.tone, title: notice.title, ...(notice.detail === undefined ? {} : { detail: notice.detail }) });
  });
  teleport.onGo((go: TeleportGoFrame): void => {
    if (go.mode === 'hideout') {
      parts.send({ type: 'teleport_spot', zone: go.zone, x: go.x, z: go.z });
      return;
    }
    void copy.enter();
  });
  startGroupOffers({ live: server.live, party, toasts });
  startFightTogether(server.live, party, copy, toasts);
  const drops: HideoutDrops = createHideoutDrops({
    live: server.live,
    content: parts.content,
    send: parts.send,
    sync: parts.sync,
    notify: (tone: 'friend' | 'teleport' | 'warn', title: string, detail?: string): void => {
      toasts.note({ tone, title, ...(detail === undefined ? {} : { detail }) });
    },
    remote: (): boolean => copy.remote(),
  });
  const heroStore = createBrowserStore();
  const pointed: PointedItems = parts.pointed ?? createPointedItems();
  const noteFound: (name: string, shown: ItemShown) => void = createFoundNotes(toasts, pointed);
  const named: WayfarerItems = createWayfarerItems({
    content: parts.content,
    world: (): World | null => current,
    me: (): string | null => readHeroName(heroStore),
    pointed,
    muted: (name: string): boolean => mutes.has(name),
    show: (item: ItemInstance, x: number, y: number): void => parts.screen.showLinkedItem(item, x, y),
    showPlaces: (advice: PlaceAdvice): void => parts.screen.showPlaces(advice),
    find(item: ItemInstance): boolean {
      const shown: ItemShown = parts.screen.showItem(item.uid);
      noteFound(itemName(parts.content, item), shown);
      return shown === 'shown';
    },
  });
  const chat: HideoutChat = startHideoutChat(
    server,
    parts.hud,
    (): boolean => current !== null && current.dialogue === null && current.player.alive,
    mutes,
    (name: string, line: ChatLine | null, anchor: HTMLElement, own: boolean): void => {
      if (nameRoute(name, own, readHeroName(heroStore)) === 'own_profile') parts.openProfile?.(name);
      else menu.openName(name, line, anchor);
    },
    party,
    {
      toasts,
      teleport: (name: string): boolean => teleport.ask(name),
      canTeleport: (): boolean => teleport.available(),
      openFriends: (): void => social.open('friends'),
      friendsOpen: (): boolean => social.isOpen(),
      content: parts.content,
      items: {
        ...named.hooks,
        label: (item: TradeItem): { readonly name: string; readonly color: string } => {
          const instance: ItemInstance = tradeItemInstance(item);
          return { name: itemName(parts.content, instance), color: rarityOf(parts.content, instance).color };
        },
        show: (item: TradeItem, x: number, y: number): void => {
          if (!parts.content.itemBases.has(item.base)) return;
          parts.screen.showLinkedItem(tradeItemInstance(item), x, y);
        },
        move: (x: number, y: number): void => parts.screen.moveLinkedItem(x, y),
        hide: (): void => parts.screen.hideLinkedItem(),
      },
    },
  );
  startFinderView({ slot: chat.partiesSlot, panels: chat.panels, flow: party, zoneName: (zone: string): string | null => parts.content.zones.get(zone)?.name ?? null, now: (): number => performance.now() });
  startInviteJoin({ live: server.live, party, store: createSessionStore(), selfName: (): string | null => readHeroName(heroStore), notify: (text: string): void => chat.notice(text) });
  const motion: MotionWatch = watchMotion();
  const supporters: SupporterView = createSupporterView({ scene: parts.scene, particles: parts.particles, reducedMotion: (): boolean => motion.reduced, dressPortal: parts.dressPortal });
  const otherFx: OtherFx = createOtherFx({ arrived: (x: number, z: number): void => supporters.arrived(x, z), portalOf: (id: string): PortalLook => supporters.portalOf(id), scene: parts.scene, content: parts.content, effects: parts.effects, particles: parts.particles, reducedMotion: (): boolean => motion.reduced });
  const fxCapture: FxCaptureState = createFxCaptureState();
  const gestures = createGestureClips(fetchGestureClip(parts.loader, parts.gate));
  const perform = localEmote(gestures, parts.emote);
  const others: Others = createOthers({
    scene: parts.scene,
    library: parts.library,
    content: parts.content,
    feather: parts.feather,
    camera: parts.camera,
    labels: parts.labels,
    load: (needs: CharacterNeeds): Promise<void> => loadNeedsPaced(parts.loader, parts.content, parts.dresser, parts.library, needs, parts.gate),
    prepare: parts.prepareBody,
    clock: (): number => performance.now(),
    sight: parts.sight,
    gestures,
    fx: otherFx,
    particles: parts.particles,
    reducedMotion: (): boolean => motion.reduced,
  });
  const trip: WayfarerTrip = createWayfarerTrip((frame: string): boolean => server.live.party(frame), (event: LiveEvent): void => others.handle(event));
  const trade: PlayerTrade = createTradeFlow({ live: server.live, world: (): World | null => current, sync: parts.sync, clock: (): number => Date.now(), timers: WINDOW_TIMERS });
  parts.screen.attachPlayerTrade(trade);
  const menu: HideoutMenu = startHideoutMenu({
    server,
    chat,
    mutes,
    others,
    root: parts.hud,
    frame: parts.labels,
    events: window,
    openDirect: (name: string): void => chat.openDirect(name),
    openProfile: parts.openProfile,
    trade: { ready: (): boolean => trade.ready(), busy: (): boolean => tradeBusy(trade.state()), start: (target: OtherTarget): void => trade.ask(target.id, target.name) },
    party: {
      standing: (name: string): PartyStanding => partyStanding(party.state(), party.available(), name),
      invite: (name: string): void => {
        if (!party.invite(name)) chat.notice(t(HIDEOUT_CHAT.unsentText));
      },
    },
    teleport: {
      available: (): boolean => teleport.available(),
      ask: (name: string): void => {
        teleport.ask(name);
      },
    },
  });
  const people: SocialFlow = createSocialFlow({
    api: server.online,
    blocks: server.api,
    token: (): string | null => server.token(),
    now: (): number => performance.now(),
    signal: (): AbortSignal => AbortSignal.timeout(HIDEOUT_CHAT.requestMs),
    unblocked: (result: BlockResult, name: string): string => {
      if (result.kind !== 'ok') return blockText(result, name, false) ?? '';
      menu.refreshBlocks();
      return unblockedText(name, mutes.has(name));
    },
  });
  parts.attachPrivacy(people);
  const social: SocialPanel = parts.screen.attachSocial({
    flow: people,
    friends: {
      friends: (): FriendsState => chat.friends(),
      onFriends: (listener: (state: FriendsState) => void): void => chat.onFriends(listener),
      befriend: (name: string): Promise<FriendResult> => chat.befriend(name),
      accept: (name: string): void => void chat.accept(name),
      remove: (name: string): void => void chat.unfriend(name),
      refreshFriends: (): void => {
        for (const name of chat.friends().list?.incoming ?? []) toasts.dismiss(`friend-req:${name.toLowerCase()}`);
        chat.refreshFriends();
      },
    },
    zoneName,
    pick: (person: Person, anchor: HTMLElement): void => {
      if (person.kind === 'you') parts.openProfile?.(person.name);
      else menu.openName(person.name, null, anchor);
    },
    message: (name: string): void => chat.openDirect(name),
    teleport: (name: string): void => void teleport.ask(name),
    canTeleport: (): boolean => teleport.available(),
    closed: (panel: HTMLElement): void => menu.closeName(panel),
  });
  const standsAt = (line: ChatLine): Ground | null => {
    if (current?.zone.id !== LIVE_ZONE) return null;
    if (line.own === true) return { x: current.player.pos.x, z: current.player.pos.z };
    const id: string | null = line.from !== null && others.groundOf(line.from) !== null ? line.from : others.resident(line.name) ? (others.named(line.name)?.id ?? null) : null;
    return id === null ? null : others.groundOf(id);
  };
  let speech: SpeechState = NO_SPEECH;
  let step: number = 0;
  const bubbles: SpeechBubbles = createSpeechBubbles(parts.labels);
  const otherId = (speaker: Speaker): string | null => {
    switch (speaker.kind) {
      case 'self':
        return null;
      case 'other':
        return speaker.id;
      case 'resident':
        return speaker.id !== null && others.headOf(speaker.id) !== null ? speaker.id : others.residentId(speaker.name);
    }
    return null;
  };
  const otherHead = (speaker: Speaker): OtherHead | null => {
    const id: string | null = otherId(speaker);
    return id === null ? null : others.headOf(id);
  };
  const homeOf = (world: World | null, speaker: Speaker): BubbleHome | null => {
    if (speaker.kind !== 'self') {
      const id: string | null = otherId(speaker);
      const holder: HTMLElement | null = id === null ? null : others.holderOf(id);
      return holder === null ? null : { kind: 'held', holder };
    }
    if (world === null) return null;
    const head: OtherHead = heroHead(world);
    return { kind: 'world', ...head };
  };
  const heroHead = (world: World): OtherHead => {
    const { pos } = world.player;
    return { x: pos.x, y: world.zone.floorHeight + standLift(world.zone, world.content.props, pos.x, pos.z) + parts.headRiseOf(world.player.id, step) + HEAD_TOP.gap, z: pos.z };
  };
  const drawnHere = (speaker: Speaker): boolean => speaker.kind === 'self' || (current?.zone.id === LIVE_ZONE && otherHead(speaker) !== null);
  const heardVoice = (line: ChatLine, phase: VoicePhase): void => {
    const now: number = performance.now();
    switch (phase) {
      case 'started':
        speech = voiceStarted(speech, line.id, now);
        return;
      case 'ended':
        speech = voiceEnded(speech, line.id, now);
        return;
      case 'failed':
        speech = voiceFailed(speech, line.id, now);
        return;
    }
  };
  const voices: VoicesSetting = createVoicesSetting(heroStore);
  const voice: ResidentVoice = createResidentVoice({ serverUrl: server.url, fetch: server.fetch, standsAt, selfName: (): string | null => readHeroName(heroStore), speak: parts.speak, heard: heardVoice, players: { voicesOn: (): boolean => voices.on(), muted: (name: string): boolean => mutes.has(name) } });
  const unvoiced: UnvoicedNotes = createUnvoicedNotes();
  const radio = server.live.voice ? voiceChat(server.live.voice, parts.controls, chat.language) : null;
  const talkView: TalkView | null = startTalk(chat);
  server.live.subscribe((event: LiveEvent): void => {
    if (event.type === 'gone') radio?.lost();
    trip.hear(event);
    named.hear(event);
    others.handle(event);
    supporters.handle(event);
    speech = heard(speech, event);
    const spoken: SpokenLine | null = spokenOf(speech, event);
    if (spoken !== null && drawnHere(spoken.speaker)) speech = say(speech, spoken, performance.now());
    voice.handle(event);
    if (event.type === 'voice' && event.frame.type === 'unvoiced') {
      const note: string | null = unvoiced.note(event.frame.reason);
      if (note !== null) chat.notice(note);
    }
    if (event.type === 'auction_sold') {
      const soldName: string = itemName(parts.content, tradeItemInstance(event.item));
      toasts.note({
        tone: 'auction',
        title: t('Sold {item} for {price} gold', { item: soldName, price: event.price }),
        detail: t('{proceeds} gold ready to collect at the Auction House', { proceeds: event.proceeds }),
      });
      parts.onAuctionSold?.();
    }
    chat.handle(event);
    menu.handle(event);
    updateNotice.handle(event);
  });
  copy.onNote((text: string): void => {
    chat.notice(text);
  });
  const copyGame: CopyGame = startCopyGame({ flow: copy, reload: parts.reload, timers: WINDOW_TIMERS, clock: (): number => performance.now() });
  let enteredZone: string | null = null;
  let resetTrip: boolean = false;
  let lastPos: { readonly x: number; readonly z: number } | null = null;
  return {
    copy: copyGame,
    fxWorld: (world: World): World => (current?.zone.id === LIVE_ZONE && !copy.remote() ? otherFx.fxWorld(world) : world),
    frame(dt: number, playing: boolean, world: World, presenting: boolean, events: readonly WorldEvent[] = []): void {
      current = world;
      step = dt;
      copyGame.played(playing);
      named.frame();
      const inHideout: boolean = playing && world.zone.id === LIVE_ZONE;
      const inLiveHideout: boolean = inHideout && !copy.remote();
      const movedPos: boolean = lastPos !== null && Math.hypot(world.player.pos.x - lastPos.x, world.player.pos.z - lastPos.z) > EMOTE_BAR.moveThreshold;
      lastPos = { x: world.player.pos.x, z: world.player.pos.z };
      const moving: boolean = movedPos || world.player.intent.type === 'move';
      const rig = loadedHeroRig(parts.content, parts.library, world.player);
      emoteBar.frame(inLiveHideout && presenting, Date.now(), moving, world.player.action !== null, rig?.def.gestureSet?.clips, supporters.tier());
      const activeEmote = emoteBar.active();
      perform(rig, activeEmote);
      const stand: Stand = {
        zone: playing ? world.zone.id : null,
        x: world.player.pos.x,
        z: world.player.pos.z,
        facing: world.player.facing,
        ...(activeEmote === null ? {} : { act: activeEmote.id, actAt: activeEmote.at }),
      };
      if (enteredZone !== world.zone.id) {
        enteredZone = world.zone.id;
        resetTrip = true;
        others.clear();
        supporters.clear();
        bubbles.clear();
        if (world.zone.id !== LIVE_ZONE) drops.clear();
        speech = { ...speech, bubbles: [] };
      }
      server.live.update(stand);
      if (inLiveHideout && server.live.canFx()) {
        const stamp: number = performance.now();
        for (const payload of captureHideoutFx(world, events, fxCapture)) server.live.fx(hideoutFxFrame(payload, stamp));
      } else {
        fxCapture.travelSkill = null;
      }
      if (playing) party.where(world.zone.id, world.player.level);
      chat.frame(playing && metOthers(world), world.zone.id === LIVE_ZONE);
      social.setPlaying(playing && !hudHidden(world));
      people.frame(playing, social.isOpen());
      toasts.frame(Date.now());
      drops.frame(dt, world, inHideout);
      radio?.frame(playing, inParty(party.state()), inLiveHideout);
      talkView?.frame(inHideout && chat.open());
      if (!presenting) {
        menu.frame(false, world.player.pos);
        return;
      }
      trip.frame(stand, performance.now(), resetTrip);
      resetTrip = false;
      const floorAt: FloorAt = othersFloor(world);
      others.update(dt, floorAt, world);
      supporters.frame(dt, inLiveHideout && world.player.alive ? { x: stand.x, y: floorAt(stand.x, stand.z), z: stand.z, act: activeEmote } : null, others, floorAt);
      menu.frame(inHideout, world.player.pos);
    },
    playerAt: (x: number, y: number): string | null => (current?.zone.id === LIVE_ZONE ? others.playerAt({ x, y }) : null),
    hoverPlayer(id: string | null): void {
      menu.hover(id);
    },
    pressPlayer: (id: string | null): boolean => {
      const resident: string | null = id === null ? null : others.residentNamed(id);
      if (resident === null) return menu.press(id);
      menu.press(null);
      chat.openDirect(resident);
      return true;
    },
    characters: (): readonly MapCharacter[] => {
      const list: MapCharacter[] = current?.zone.id === LIVE_ZONE ? [...others.residents()] : [];
      if (current !== null && copy.remote()) {
        const members = party.state().members;
        for (const hero of current.heroes) {
          if (hero.id === current.player.id) continue;
          const matched = members.find((member): boolean => member.hero === hero.id);
          const labelName: string = matched?.name ?? current.content.player.heroes.find((def): boolean => def.id === hero.hero)?.name ?? '';
          list.push({ name: labelName, x: hero.pos.x, z: hero.pos.z, party: true, alive: hero.alive });
        }
      }
      return list;
    },
    drops: (): readonly GroundItem[] => drops.ground(),
    dropAt: (groundId: number): GroundItem | null => drops.dropAt(groundId),
    dropItem: (world: World, inventoryIndex: number): boolean => drops.dropItem(world, inventoryIndex),
    pickupDrop: (groundId: number): boolean => (current === null ? false : drops.pickupDrop(current, groundId)),
    linkItem: (item: ItemInstance): boolean => chat.linkItem(item),
    supporterTier: (): SupporterTier | null => supporters.tier(),
    tags(): readonly WorldTag[] {
      const world: World | null = current;
      speech = expire(speech, performance.now());
      return [...others.tags(), ...bubbles.update(shownBubbles(speech), (speaker: Speaker): BubbleHome | null => homeOf(world, speaker), performance.now())];
    },
  };
}

function startTalk(chat: HideoutChat): TalkView | null {
  if (!talkAvailable({ global: window, document, secure: window.isSecureContext, framed: window.self !== window.top })) return null;
  const view: { current: TalkView | null } = { current: null };
  const talk: PushToTalk = createPushToTalk({
    make: browserRecognition(window),
    language: (): string => chat.language.spoken.value(),
    timers: WINDOW_TIMERS,
    changed: (state: TalkState): void => view.current?.changed(state),
    done: (outcome: TalkOutcome): void => {
      if (outcome.kind === 'heard') chat.draft(outcome.text);
      const note: string | null = view.current?.done(outcome) ?? null;
      if (note !== null) chat.notice(note);
    },
  });
  view.current = createTalkView({ slot: chat.talkSlot, events: window, talk, usable: (): boolean => chat.open() });
  return view.current;
}

export type PlayerHooks = Pick<InputHooks, 'playerAt' | 'hoverPlayer' | 'pressPlayer' | 'extraGround' | 'pickupDrop'>;

export function playerHooks(hideout: Hideout | null): PlayerHooks {
  return {
    playerAt: (x: number, y: number): string | null => hideout?.playerAt(x, y) ?? null,
    hoverPlayer: (id: string | null): void => hideout?.hoverPlayer(id),
    pressPlayer: (id: string | null): boolean => hideout?.pressPlayer(id) ?? false,
    extraGround: (): readonly GroundItem[] => hideout?.drops() ?? [],
    pickupDrop: (groundId: number): boolean => hideout?.pickupDrop(groundId) ?? false,
  };
}
