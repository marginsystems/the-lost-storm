import { endedActs } from '../../sim/world/flags.ts';
import { hudHidden } from '../../sim/world/hud.ts';
import type { World } from '../../sim/world/types.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { calm } from '../keep/keep-prompt.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { parseSyncRecord, SYNC_KEY } from '../backend/sync-record.ts';
import { createBrowserStore } from '../storage.ts';
import { readHeroName } from '../lobby/hero-name.ts';
import { mountTitleInviteBanner } from '../party/invite-banner.ts';
import { buildInviteUrl, captureInviteFromLocation, createSessionStore, INVITE_LINK, stripSearchParam } from '../party/invite-link.ts';
import { discordLinkOf, dismissNudge, IDLE_NUDGE, readSeenNudges, stepNudge, writeSeenNudges } from './community-nudge.ts';
import type { NudgeState } from './community-nudge.ts';
import { createCommunityNudgeView } from './community-nudge-view.ts';
import type { CommunityNudgeView } from './community-nudge-view.ts';
import { feedbackBody, isSliceComplete, LAUNCH_KEY, readLaunchState, serializeLaunchState, takeEnd } from './alpha.ts';
import type { CountedEvent, Device, FeedbackContext, LaunchState, Progress, Rating } from './alpha.ts';
import { createAskView } from './ask-view.ts';
import type { AskView } from './ask-view.ts';
import { ASK_PROMPT, IDLE_ASK, keepAskSpent, readAskSpent, spendAsk, stepAsk, worthAsking } from './ask-prompt.ts';
import type { AskPrompt } from './ask-prompt.ts';
import { ALPHA_RULES } from './data.ts';
import { LINK_SET } from './link-set.ts';
import { createFeedbackCard } from './feedback-card.ts';
import type { CardHooks, CardMode, FeedbackCard } from './feedback-card.ts';
import { createLaunchLoop } from './launch-loop.ts';
import type { LaunchLoop, SendResult } from './launch-loop.ts';
import { addPlayed, PLAYED_KEY, readPlayed } from './played.ts';

export interface LaunchOptions {
  readonly serverUrl: string | undefined;
  readonly build: string | undefined;
  readonly device: Device;
  readonly hud: HTMLElement;
  readonly title: HTMLElement;
  readonly onEnd: () => void;
  readonly quiet: () => boolean;
}

export interface Launch {
  readonly canSend: boolean;
  readonly feedback: (() => void) | null;
  update(world: World, dt: number, playing: boolean): void;
  yieldSeat(taken: boolean): void;
  note(event: CountedEvent): void;
  open(mode: CardMode): void;
  forgetPlayed(): void;
  keepPlayed(): void;
  rereadPlayed(): void;
}

const LAUNCH = { observeEvery: 1, saveEvery: 30, requestMs: 8000, secondsPerMinute: 60, maxFrame: 0.1, endDelay: 6 } as const;

function connect(server: ServerUrl, store: KeyValueStore, device: Device): LaunchLoop | null {
  if (server.kind !== 'ok') return null;
  const serverUrl: string = server.url;
  return createLaunchLoop({
    serverUrl,
    fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init),
    store,
    timers: createBrowserTimers(),
    rules: ALPHA_RULES,
    device,
    token: (): string | null => parseSyncRecord(store.read(SYNC_KEY), serverUrl)?.token ?? null,
    signal: (): AbortSignal => AbortSignal.timeout(LAUNCH.requestMs),
  });
}

function endOnDevice(store: KeyValueStore): (progress: Progress) => boolean {
  let state: LaunchState = readLaunchState(store.read(LAUNCH_KEY));
  return (progress: Progress): boolean => {
    const next: LaunchState | null = takeEnd(state, ALPHA_RULES, progress);
    if (next === null) return false;
    state = next;
    store.write(LAUNCH_KEY, serializeLaunchState(state));
    return true;
  };
}

export function startLaunch(options: LaunchOptions): Launch {
  const store: KeyValueStore = createBrowserStore();
  const loop: LaunchLoop | null = connect(readServerUrl(options.serverUrl), store, options.device);
  let played: number = readPlayed(store.read(PLAYED_KEY));
  let unsaved: number = 0;
  let sinceObserved: number = 0;
  let zone: string = 'title';
  let level: number = 1;

  const savePlayed = (): void => {
    if (unsaved === 0) return;
    unsaved = 0;
    store.write(PLAYED_KEY, String(Math.floor(played)));
  };

  const context = (): FeedbackContext => ({ zone, level, minutes: Math.floor(played / LAUNCH.secondsPerMinute), device: options.device, build: options.build ?? '' });
  let ask: AskPrompt = readAskSpent(store) ? spendAsk(IDLE_ASK) : IDLE_ASK;
  const spend = (): void => {
    if (ask.spent) return;
    ask = spendAsk(ask);
    keepAskSpent(store);
  };
  const inviteUrl = (): string | null => buildInviteUrl(LINK_SET.share, readHeroName(store));
  const sessionStore: KeyValueStore = createSessionStore();
  const pendingInviter: string | null = captureInviteFromLocation(window.location.search, sessionStore);
  if (pendingInviter !== null) {
    if (sessionStore.write(INVITE_LINK.storageKey, pendingInviter)) stripSearchParam(INVITE_LINK.param);
    mountTitleInviteBanner(options.title, pendingInviter);
  }
  const hooks: CardHooks = {
    links: LINK_SET.outbound,
    site: LINK_SET.share,
    shareUrl: inviteUrl,
    timers: createBrowserTimers(),
    send:
      loop === null
        ? null
        : async (rating: Rating, text: string): Promise<SendResult> => {
            spend();
            return loop.send(feedbackBody(rating, text, context()));
          },
  };
  const card: FeedbackCard = createFeedbackCard(options.hud, 'game', hooks);
  const titleCard: FeedbackCard | null = loop === null ? null : createFeedbackCard(options.title, 'title', hooks);
  const takeEndCard: (progress: Progress) => boolean = loop === null ? endOnDevice(store) : (progress: Progress): boolean => loop.takeEndCard(progress);
  let nudge: NudgeState = { ...IDLE_NUDGE, seen: readSeenNudges(store) };
  const nudgeView: CommunityNudgeView = createCommunityNudgeView(options.hud, {
    inviteUrl,
    discordHref: discordLinkOf(LINK_SET.outbound),
    onDismiss: (): void => {
      nudge = dismissNudge(nudge);
      writeSeenNudges(store, nudge.seen);
      nudgeView.show(null);
    },
  });
  const askView: AskView = createAskView(options.hud, {
    rate: (rating: Rating): void => {
      spend();
      card.open('ask', rating);
    },
    later: spend,
  });
  const feedbackSent = (): boolean => loop !== null && (loop.state().counted.includes('sent_feedback') || loop.state().pending.includes('sent_feedback'));
  let seatTaken: boolean = false;
  const stepAskLine = (world: World, dt: number, playing: boolean): void => {
    const worth: boolean = worthAsking({ canSend: loop !== null, spent: ask.spent, sent: feedbackSent(), minutes: Math.floor(played / LAUNCH.secondsPerMinute), level, zone, flags: world.player.flags });
    const onScreen: boolean = playing && world.player.alive && world.dialogue === null && !hudHidden(world) && options.quiet() && !card.isOpen && !seatTaken;
    const next: AskPrompt = stepAsk(ask, { worth, onScreen, calm: calm(world.monsters, world.player.pos, world.time - world.glitch.lastFight), dt: Math.min(LAUNCH.maxFrame, dt) });
    if (next.spent && !ask.spent) keepAskSpent(store);
    ask = next;
    askView.setShown(ask.visible);
    const isCalm: boolean = calm(world.monsters, world.player.pos, world.time - world.glitch.lastFight);
    const showNudge: boolean = onScreen && !ask.visible;
    const nextNudge: NudgeState = stepNudge(nudge, { zone, level, endedActs: endedActs(world).size, onScreen: showNudge, calm: isCalm, dt: Math.min(LAUNCH.maxFrame, dt) });
    if (nextNudge.seen.length !== nudge.seen.length) writeSeenNudges(store, nextNudge.seen);
    nudge = nextNudge;
    nudgeView.show(showNudge ? nudge.active : null);
  };
  let endTaken: boolean = false;
  let endWait: number = 0;

  if (titleCard !== null) document.getElementById('title-feedback')?.addEventListener('click', (): void => titleCard.open('ask'));
  if (loop !== null) {
    loop.note('opened_game');
    void loop.flush();
    window.addEventListener('online', (): void => void loop.flush());
  }
  document.addEventListener('visibilitychange', (): void => {
    if (document.hidden) savePlayed();
  });

  return {
    canSend: loop !== null,
    feedback: loop === null ? null : (): void => card.open('ask'),
    update(world: World, dt: number, playing: boolean): void {
      zone = world.zone.id;
      level = world.player.level;
      if (playing && titleCard?.isOpen === true) titleCard.close();
      stepAskLine(world, dt, playing);
      if (!playing) return;
      played = addPlayed(played, dt);
      unsaved += dt;
      if (unsaved > LAUNCH.saveEvery) savePlayed();
      const progress: Progress = { flags: world.player.flags, ended: endedActs(world) };
      if (!endTaken && isSliceComplete(ALPHA_RULES, progress)) endWait += dt;
      if (!endTaken && endWait >= LAUNCH.endDelay && takeEndCard(progress)) {
        endTaken = true;
        options.onEnd();
        card.open('end');
      }
      sinceObserved += dt;
      if (sinceObserved < LAUNCH.observeEvery) return;
      sinceObserved = 0;
      loop?.observe({ zone: world.zone.id, flags: world.player.flags, alive: world.player.alive });
    },
    yieldSeat: (taken: boolean): void => {
      seatTaken = taken;
    },
    note: (event: CountedEvent): void => loop?.note(event),
    open: (mode: CardMode): void => card.open(mode),
    keepPlayed: savePlayed,
    rereadPlayed: (): void => {
      played = readPlayed(store.read(PLAYED_KEY));
      unsaved = 0;
    },
    forgetPlayed: (): void => {
      played = 0;
      unsaved = 0;
      ask = IDLE_ASK;
      store.remove(PLAYED_KEY);
      store.remove(ASK_PROMPT.key);
    },
  };
}
