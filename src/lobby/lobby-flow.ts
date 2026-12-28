import type { WebGLRenderer } from 'three';
import type { HeroAppearance } from '../../sim/appearance.ts';
import type { Content } from '../../sim/content/types.ts';
import type { QualityName } from '../mobile/quality.ts';
import { appleTouchDevice } from '../mobile/apple-touch.ts';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CharacterLibrary } from '../render/character-loader.ts';
import type { FramePacer } from '../render/paced-work.ts';
import { WARM_UP } from '../render/warm-up.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { ArrivalPart, LoadProgress } from '../cover/load-progress.ts';
import { watchVeil } from '../cover/watched-veil.ts';
import type { WatchedVeil } from '../cover/watched-veil.ts';
import { createVeil, VEIL } from '../veil.ts';
import { BOUNDED_WAIT, framesWithin, within } from '../bounded-wait.ts';
import { createBrowserFrames, createBrowserTimers } from '../browser-timers.ts';
import { LOBBY_RESUME } from './lobby-resume.ts';
import type { CreatorDraft } from './character-creator-model.ts';
import type { CreateCheck } from './character-desk.ts';
import { createCharacterControls } from './character-controls.ts';
import type { CharacterControls, CharacterHooks } from './character-controls.ts';
import type { Lobby } from './compact.ts';
import { choiceCounts } from './hero-choice.ts';
import { createLobbyFps } from './lobby-fps.ts';
import type { LobbyFps } from './lobby-fps.ts';
import { createLobbyScreen, LOBBY_SCREEN } from './lobby-screen.ts';
import { t } from '../../sim/text/translate.ts';
import type { LobbyCreatorActions, LobbyScreen, LobbyView, SheetView } from './lobby-screen.ts';
import type { LobbyDetail } from './lobby-detail.ts';
import { createLobbyPreparation, lobbyCovered, type LobbyPreparation } from './lobby-preparation.ts';
import { createLobbyStage } from './lobby-stage.ts';
import type { LobbyStage } from './lobby-stage.ts';
import { bodyKey, type LobbyLook } from './lobby-body.ts';
import { createCharacterChange } from './character-change.ts';
import type { CharacterChange } from './character-change.ts';
import type { PeekedCharacter } from './character-peek.ts';
import { litCards } from './character-strip-model.ts';
import type { CardView } from './character-strip-model.ts';
import { enterThroughGate } from './gate-entry.ts';
import { misted, startCrossing, veiled } from './passage-cover.ts';
import type { Crossing } from './passage-cover.ts';
import type { PassageCover } from './passage-cover.ts';
import type { GatePass } from '../title-gate.ts';
import { HOST } from '../host.ts';
import { startsInPlay } from '../quick-start.ts';

export const LOBBY_FLOW = {
  settleFrames: 2,
  drawnFrames: 3,
  goneClass: 'gone',
  pauseSelector: '#hud > .pause',
  cardSelector: '#hud > .fb',
  pauseOpenClass: 'open',
  bodyMark: 'lobby',
} as const;

export interface LobbyCreatorParts {
  readonly appearance: () => HeroAppearance;
  readonly expect: () => void;
  readonly preview: (draft: CreatorDraft | null) => Promise<boolean> | null;
  readonly confirm: (draft: CreatorDraft) => void;
}

export interface LobbyFlowParts {
  readonly entered: () => boolean;
  readonly root: HTMLElement;
  readonly veil: HTMLElement;
  readonly title: HTMLElement;
  readonly gateBack: (show: () => void) => Promise<void>;
  readonly hud: HTMLElement;
  readonly renderer: WebGLRenderer;
  readonly content: Content;
  readonly library: CharacterLibrary;
  readonly loader: GLTFLoader;
  readonly lobby: Lobby | null;
  readonly look: () => LobbyLook;
  readonly fetchBody: (character: PeekedCharacter) => Promise<void>;
  readonly view: () => SheetView;
  readonly begin: () => void;
  readonly ready: () => Promise<void>;
  readonly rehearse: () => Promise<void>;
  readonly load: LoadProgress<ArrivalPart>;
  readonly carried: () => readonly ArrivalPart[];
  readonly enterColour: () => string | null;
  readonly startOver: () => void;
  readonly chooseHero: (id: string) => void;
  readonly previewHero: (id: string | null) => void;
  readonly creator?: LobbyCreatorParts;
  readonly characters: CharacterHooks;
  readonly openSettings: () => void;
  readonly openFeedback: (() => void) | null;
  readonly tier: () => QualityName;
  readonly detail: () => LobbyDetail;
  readonly warmPacer: FramePacer;
  readonly restore: () => void;
  readonly wholeCanvas: () => void;
  readonly clearOut: () => Promise<void>;
  readonly showFps: () => boolean;
  readonly qualityTier: () => string;
  readonly bed: (shown: boolean) => void;
}

export interface LobbyFlow {
  readonly active: boolean;
  readonly moving: boolean;
  readonly covering: boolean;
  render(dt: number): boolean;
  open(pass?: GatePass): Promise<void>;
  straight(): boolean;
  toTitle(): Promise<void>;
  warm(): Promise<void>;
  steered(): boolean;
  restage(): void;
  ahead(look: LobbyLook): void;
}

async function settled(node: HTMLElement): Promise<void> {
  const finite: Animation[] = node.getAnimations({ subtree: true }).filter((animation: Animation): boolean => animation.effect?.getComputedTiming().endTime !== Infinity);
  await within(Promise.allSettled(finite.map((animation: Animation): Promise<Animation> => animation.finished)), createBrowserTimers(), BOUNDED_WAIT.settleMs);
}

function frames(count: number): Promise<void> {
  return framesWithin(createBrowserFrames(), createBrowserTimers(), count, BOUNDED_WAIT.frameMs);
}

function lend(screen: LobbyScreen, hud: HTMLElement, selector: string, open: () => void): void {
  const pause: Element | null = document.querySelector(selector);
  if (!(pause instanceof HTMLElement)) return;
  screen.root.after(pause);
  const watcher: MutationObserver = new MutationObserver((): void => {
    if (pause.classList.contains(LOBBY_FLOW.pauseOpenClass)) return;
    watcher.disconnect();
    void settled(pause).then((): boolean => {
      const closed: boolean = !pause.classList.contains(LOBBY_FLOW.pauseOpenClass);
      if (closed) hud.append(pause);
      return closed;
    });
  });
  open();
  if (!pause.classList.contains(LOBBY_FLOW.pauseOpenClass)) {
    hud.append(pause);
    return;
  }
  watcher.observe(pause, { attributes: true, attributeFilter: ['class'] });
}

export function createLobbyFlow(parts: LobbyFlowParts): LobbyFlow {
  const characters: CharacterControls = createCharacterControls(parts.content, parts.characters);
  const straight = (): boolean => startsInPlay(HOST, parts.entered());
  let wentStraight: boolean = false;
  let crossing: boolean = false;
  const view = (): LobbyView => {
    const sheet: SheetView = parts.view();
    return { ...sheet, ...characters.view(sheet.name) };
  };
  const stage: LobbyStage = createLobbyStage(parts.content, parts.library, parts.loader, parts.warmPacer, parts.detail);
  const veil: WatchedVeil = watchVeil(createVeil(parts.veil));
  parts.load.follow(veil.progress);
  let active: boolean = false;
  let busy: boolean = false;
  let held: boolean = false;
  let previewing: boolean = false;
  let turning: Promise<void> = Promise.resolve();
  let undrawn: number = 0;
  let drawn: (() => void) | null = null;
  const creator: LobbyCreatorParts | undefined = parts.creator;
  const clearPreview = (): void => {
    if (creator === undefined || !previewing) return;
    previewing = false;
    parts.previewHero(null);
    void creator.preview(null);
  };
  const holdControls = (next: boolean): void => {
    held = next;
    screen.setBusy(next);
  };
  const preparation: LobbyPreparation = createLobbyPreparation();
  const covered = (): boolean => lobbyCovered(veil.closed, held, undrawn);
  const warmStage = (): Promise<void> => {
    const look: LobbyLook = parts.look();
    const tier: QualityName = parts.tier();
    const key: string = JSON.stringify([tier, parts.detail(), bodyKey(parts.content, parts.library, look)]);
    stage.dress(look);
    return preparation.request(key, (): Promise<void> => stage.warm(parts.renderer, tier));
  };

  const lobbyAhead = (): boolean => active || !parts.title.classList.contains(LOBBY_FLOW.goneClass);
  let rosterPending: boolean = false;
  const warmOthers = (): void => {
    if (!lobbyAhead() || busy || !rosterPending) return;
    rosterPending = false;
    void stage.prepareOthers(characters.others(), parts.fetchBody).catch((): void => undefined);
  };

  const scheduleRoster = (): void => {
    const current: Promise<void> | null = preparation.current;
    void (current ?? Promise.resolve()).then((): void => {
      if (!lobbyAhead() || current !== preparation.current) return undefined;
      rosterPending = true;
      warmOthers();
      return undefined;
    }).catch((): void => undefined);
  };

  const swap = async (into: boolean, middle: () => void, cover: PassageCover, hold: () => Promise<void> = (): Promise<void> => Promise.resolve(), rehearse: () => Promise<void> = (): Promise<void> => Promise.resolve()): Promise<void> => {
    if (busy) return;
    busy = true;
    const fromLobby: boolean = !into && active;
    holdControls(true);
    if (!into) {
      screen.hide(fromLobby);
      if (fromLobby) stage.arrival.carry();
    }
    parts.load.begin(parts.carried());
    await cover.close();
    if (fromLobby && appleTouchDevice() && covered()) stage.releaseTargets();
    await cover.during(
      within(hold(), createBrowserTimers(), WARM_UP.compileWaitMs)
        .then(rehearse)
        .catch((error: unknown): void => warnInConsole(`Drawing the interface ahead failed: ${String(error)}`)),
    );
    middle();
    if (!into) active = false;
    document.body.toggleAttribute(`data-${LOBBY_FLOW.bodyMark}`, into);
    if (!into) {
      rosterPending = false;
      preparation.release();
      stage.release();
      parts.restore();
      if (fromLobby) await parts.clearOut();
    }
    if (into) {
      await within(warmStage(), createBrowserTimers(), WARM_UP.compileWaitMs);
      active = true;
      holdControls(false);
      screen.show(view());
      void refresh();
    }
    await frames(LOBBY_FLOW.settleFrames);
    busy = false;
    holdControls(false);
    if (into) parts.bed(true);
    await cover.lift();
    if (into) scheduleRoster();
  };

  const refresh = async (): Promise<void> => {
    await characters.refresh();
    if (!active || changing.running) return;
    const next: LobbyView = view();
    screen.setCards(next.cards);
    screen.setUsername(next.username);
  };

  const leave = async (go: () => Promise<boolean>): Promise<void> => {
    if (busy) return;
    busy = true;
    holdControls(true);
    parts.bed(false);
    await veil.cover(null);
    if (await go()) return;
    busy = false;
    holdControls(false);
    parts.bed(true);
    warmOthers();
    await veil.lift();
  };

  let cards: readonly CardView[] = [];
  const changing: CharacterChange = createCharacterChange({
    begin(): void {
      busy = true;
      held = true;
      cards = view().cards;
      screen.setBusy(true, true);
      clearPreview();
    },
    light(key: string): void {
      cards = litCards(cards, key);
      screen.setCards(cards);
    },
    foresee(peeked: PeekedCharacter): void {
      stage.dress(peeked.look, true);
      void parts.fetchBody(peeked).catch((): void => undefined);
    },
    fade: (away: boolean): void => screen.fadeSheet(away),
    faded: (): Promise<void> => settled(screen.sheet),
    preview(peeked: PeekedCharacter): void {
      screen.clearCreator();
      screen.show({ ...peeked.sheet, cards, username: characters.username(), only: false });
    },
    settle(): void {
      screen.clearCreator();
      stage.dress(parts.look());
      holdControls(false);
      if (active) screen.show(view());
      screen.fadeSheet(false);
    },
    end(): void {
      busy = false;
      scheduleRoster();
      void refresh();
    },
  });
  const mayChange = (): boolean => !busy || changing.running;

  const drawnFrames = (): Promise<boolean> => {
    undrawn = LOBBY_FLOW.drawnFrames;
    return within(
      new Promise<void>((resolve: () => void): void => {
        drawn = resolve;
      }),
      createBrowserTimers(),
      BOUNDED_WAIT.readyMs,
    );
  };

  const enterLobby = async (pass: GatePass): Promise<void> => {
    if (busy) return;
    busy = true;
    holdControls(true);
    const arrive = (): void => {
      leaveTitle();
      busy = false;
      holdControls(false);
      screen.show(view());
      void refresh();
      parts.bed(true);
      scheduleRoster();
    };
    await enterThroughGate(pass, {
      ready: async (): Promise<boolean> => {
        await within(warmStage(), createBrowserTimers(), WARM_UP.compileWaitMs);
        const coming: LobbyView = view();
        screen.setHeroes(coming.heroes);
        screen.setCards(coming.cards);
        stage.arrival.wait();
        active = true;
        document.body.toggleAttribute(`data-${LOBBY_FLOW.bodyMark}`, true);
        return drawnFrames();
      },
      approach: (): void => stage.arrival.approach(),
      reveal: arrive,
      covered: async (): Promise<void> => {
        await veil.cover(null);
        stage.arrival.approach();
        arrive();
        await veil.lift();
      },
    });
  };

  const leaveLobby = async (): Promise<void> => {
    busy = true;
    holdControls(true);
    screen.hide();
    stage.arrival.withdraw();
    await parts.gateBack((): void => {
      parts.title.classList.remove(LOBBY_FLOW.goneClass);
    });
    active = false;
    document.body.toggleAttribute(`data-${LOBBY_FLOW.bodyMark}`, false);
    stage.arrival.approach();
    rosterPending = false;
    preparation.release();
    stage.release();
    parts.restore();
    busy = false;
    holdControls(false);
  };

  const toTitle = (): Promise<void> => {
    if (busy) return Promise.resolve();
    clearPreview();
    if (active) {
      turning = leaveLobby();
      return turning;
    }
    return swap(false, (): void => {
      parts.title.classList.remove(LOBBY_FLOW.goneClass);
    }, veiled(veil, null));
  };

  const creatorActions: LobbyCreatorActions | null = creator === undefined ? null : {
    appearance: creator.appearance,
    expect: creator.expect,
    preview(draft: CreatorDraft, loadFrame: boolean): Promise<boolean> | null {
      if (!choiceCounts({ shown: screen.shown, held })) return null;
      previewing = true;
      if (loadFrame) parts.previewHero(draft.frame);
      return creator.preview(draft);
    },
  };

  const screen: LobbyScreen = createLobbyScreen(parts.root, parts.lobby, {
    ...(creatorActions === null ? {} : { creator: creatorActions }),
    primary: (draft: CreatorDraft | null): void => {
      if (busy) return;
      if (draft !== null && creator !== undefined) {
        creator.confirm(draft);
        previewing = false;
        parts.previewHero(null);
      }
      void swap(false, parts.begin, veiled(veil, parts.enterColour()), parts.ready, parts.rehearse);
    },
    startOver: (): void => {
      holdControls(true);
      if (characters.only()) parts.startOver();
      else void remove();
    },
    settings: (): void => {
      lend(screen, parts.hud, LOBBY_FLOW.pauseSelector, parts.openSettings);
    },
    feedback: ((): (() => void) | null => {
      const open: (() => void) | null = parts.openFeedback;
      return open === null ? null : (): void => lend(screen, parts.hud, LOBBY_FLOW.cardSelector, open);
    })(),
    back: (): void => {
      void toTitle();
    },
    chooseHero: (id: string): void => {
      if (choiceCounts({ shown: screen.shown, held })) parts.chooseHero(id);
    },
    previewHero: (id: string | null): void => {
      if (choiceCounts({ shown: screen.shown, held })) parts.previewHero(id);
    },
    pick: (key: string): void => {
      if (mayChange()) void changing.move({ key, peeked: characters.peek(key), go: (): Promise<boolean> => characters.pick(key) });
    },
    create: async (name: string): Promise<string | null> => {
      if (busy) return null;
      const checked: CreateCheck = await characters.check(name);
      if (checked.kind !== 'ready') return checked.text;
      if (mayChange()) void changing.move({ key: null, peeked: null, go: (): Promise<boolean> => characters.enterNew(checked.name, checked.id) });
      return null;
    },
    suggest: (): string | null => characters.suggest(),
  });

  const remove = async (): Promise<void> => {
    const refusal: string | null = await characters.remove(view().name ?? t(LOBBY_SCREEN.unnamed));
    if (refusal !== null) {
      screen.refuse(refusal);
      holdControls(false);
      return;
    }
    await leave((): Promise<boolean> => {
      characters.reload();
      return Promise.resolve(true);
    });
  };

  const leaveTitle = (): void => {
    parts.title.classList.add(LOBBY_FLOW.goneClass);
  };

  const resume = (): Promise<void> => {
    if (active) return Promise.resolve();
    parts.veil.classList.add(VEIL.coverClass);
    document.documentElement.classList.remove(LOBBY_RESUME.className);
    return swap(
      true,
      leaveTitle,
      { ...veiled(veil, null), close: (): Promise<void> => Promise.resolve() },
      async (): Promise<void> => {
        leaveTitle();
        await settled(parts.title);
      },
    );
  };

  if (characters.resuming) void resume();
  const fps: LobbyFps = createLobbyFps(parts.root, parts.showFps, parts.qualityTier);

  return {
    get active(): boolean {
      return active;
    },
    get moving(): boolean {
      return busy || crossing;
    },
    get covering(): boolean {
      return busy && !active && !veil.closed;
    },
    render(dt: number): boolean {
      fps.frame(performance.now(), active, busy);
      if (!active) return false;
      if (covered()) return true;
      parts.wholeCanvas();
      const shown: boolean = stage.render(parts.renderer, dt, parts.tier(), window.devicePixelRatio);
      if (shown && undrawn > 0) {
        undrawn -= 1;
        if (undrawn === 0) drawn?.();
      }
      return true;
    },
    async open(pass?: GatePass): Promise<void> {
      await turning;
      if (active) return;
      if (!straight()) {
        if (pass === undefined) await swap(true, leaveTitle, veiled(veil, null));
        else await enterLobby(pass);
        return;
      }
      wentStraight = true;
      crossing = true;
      const { passed }: Crossing = await startCrossing(pass).finally((): void => {
        crossing = false;
      });
      const colour: string | null = parts.enterColour();
      await swap(
        false,
        (): void => {
          leaveTitle();
          parts.begin();
        },
        pass?.drawn === true ? misted({ pass, passed, veil, colour, share: (): number => parts.load.share, timers: createBrowserTimers() }) : veiled(veil, colour),
        parts.ready,
        parts.rehearse,
      );
    },
    straight,
    toTitle,
    warm(): Promise<void> {
      if (straight() || wentStraight || busy || active) return Promise.resolve();
      const warmed: Promise<void> = warmStage();
      scheduleRoster();
      return warmed;
    },
    steered(): boolean {
      return active && (stage.steered() || stage.preparing());
    },
    ahead(look: LobbyLook): void {
      if (!active) return;
      void stage.prepare(look).catch((): void => undefined);
    },
    restage(): void {
      if (changing.running) return;
      stage.dress(parts.look());
      if (!active || !screen.shown) return;
      const next: LobbyView = view();
      screen.setHeroes(next.heroes);
      screen.setCards(next.cards);
    },
  };
}
