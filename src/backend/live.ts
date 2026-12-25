import type { RadioFrame, VoiceChannel } from './live-protocol.ts';
import type { Clock, Timers } from './backend.ts';
import { chatRefusal, enterFrame, helloFrame, leaveFrame, LIVE_ZONE, liveUrl, moveFrame, mutesFrame, nextAct, readServerFrame, sameAct, sayable, sayFrame, thinkFrame, whisperFrame } from './live-protocol.ts';
import type { ChatItemRef, ChatLine, ChatRefusal, FriendEvent, LiveAct, LiveMove, LivePlayer, Place, ServerFrame, WhisperDirection, WhisperRefusal, Worn } from './live-protocol.ts';
import { sameMark } from '../../sim/content/supporter.ts';
import type { SupporterMark } from '../../sim/content/supporter.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { HideoutDropsFrame } from '../hideout/drops-protocol.ts';
import type { HideoutFxFrame } from '../hideout/fx-protocol.ts';
import type { PartyFrame } from '../party/party-protocol.ts';
import type { TeleportFrame } from '../party/teleport-protocol.ts';
import type { TradeFrame, TradeItem } from '../player-trade/trade-protocol.ts';
import type { VoiceFrame } from './voice-protocol.ts';
import type { Play } from './play.ts';

export const LIVE = {
  moveEveryMs: 60,
  firstRetryMs: 1000,
  longestRetryMs: 30000,
  jitterFloor: 0.5,
  tokenWaitMs: 3000,
  stillWithin: 0.01,
} as const;

export interface SocketHandlers {
  open(): void;
  message(data: unknown): void;
  closed(code: number): void;
}

export interface LiveSocket {
  pending?(): number;
  send(text: string): boolean;
  close(): void;
}

export type OpenSocket = (url: string, handlers: SocketHandlers) => LiveSocket;

export type LiveEvent =
  | { readonly type: 'welcome'; readonly you: string; readonly chat: readonly ChatLine[] }
  | { readonly type: 'present'; readonly you: string; readonly players: readonly LivePlayer[]; readonly chat: readonly ChatLine[] | null }
  | { readonly type: 'said'; readonly line: ChatLine }
  | { readonly type: 'refused'; readonly reason: ChatRefusal }
  | { readonly type: 'whisper'; readonly dir: WhisperDirection; readonly with: string; readonly line: ChatLine }
  | { readonly type: 'unsent'; readonly reason: WhisperRefusal; readonly to: string }
  | { readonly type: 'thinking'; readonly name: string; readonly on: boolean; readonly wear?: readonly string[] }
  | { readonly type: 'joined'; readonly player: LivePlayer }
  | { readonly type: 'left'; readonly id: string }
  | { readonly type: 'look'; readonly id: string; readonly name: string | null; readonly hero: string | null; readonly worn: Worn; readonly supporter?: SupporterMark | null }
  | { readonly type: 'supporter'; readonly supporter: SupporterMark | null }
  | { readonly type: 'moves'; readonly moves: readonly LiveMove[]; readonly at: number }
  | { readonly type: 'friends'; readonly event?: FriendEvent }
  | { readonly type: 'auction_sold'; readonly item: TradeItem; readonly price: number; readonly proceeds: number }
  | { readonly type: 'trade'; readonly frame: TradeFrame }
  | { readonly type: 'party'; readonly frame: PartyFrame }
  | { readonly type: 'copy'; readonly frame: CopyServerFrame; readonly bytes?: number }
  | { readonly type: 'voice'; readonly frame: VoiceFrame }
  | { readonly type: 'teleport'; readonly frame: TeleportFrame }
  | { readonly type: 'drops'; readonly frame: HideoutDropsFrame }
  | { readonly type: 'fx'; readonly frame: HideoutFxFrame; readonly at: number }
  | { readonly type: 'release'; readonly clientBuild: string; readonly updateNote: string | null }
  | { readonly type: 'update_notice'; readonly inSeconds: number; readonly note: string | null }
  | { readonly type: 'away' }
  | { readonly type: 'gone' };

export type LiveListener = (event: LiveEvent) => void;

export interface Stand {
  readonly zone: string | null;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly act?: string | null;
  readonly actAt?: number;
  readonly at?: number;
}

export interface VoiceLink {
  ready(channel: VoiceChannel): boolean;
  listen(listener: (frame: RadioFrame) => void): void;
  select(channel: VoiceChannel | null): void;
  transmit(channel: VoiceChannel, payload: { readonly type: 'voice'; readonly audio: string } | { readonly type: 'caption'; readonly text: string }): void;
}

export interface Live {
  readonly voice?: VoiceLink;
  update(stand: Stand): void;
  say(text: string, to?: string, item?: ChatItemRef | null): boolean;
  whisper(to: string, text: string, item?: ChatItemRef | null): boolean;
  think?(to: string, on: boolean, wear?: readonly string[]): boolean;
  mute(names: readonly string[]): void;
  canTrade(): boolean;
  canTradeUnidentified?(): boolean;
  trade(frame: string): boolean;
  canParty(): boolean;
  canFind(): boolean;
  canInviteWayfarer?(): boolean | null;
  party(frame: string): boolean;
  canCopy(): boolean;
  copy(frame: string): boolean;
  canTeleport(): boolean;
  teleport(frame: string): boolean;
  canDrop(): boolean;
  drop(frame: string): boolean;
  canFx(): boolean;
  fx(frame: string): boolean;
  subscribe(listener: LiveListener): () => void;
}

export interface LiveOptions {
  readonly serverUrl: string;
  readonly open: OpenSocket;
  readonly token: () => string | null;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly random: () => number;
  readonly play?: Play;
}

export function retryDelayMs(failures: number, random: number): number {
  const capped: number = Math.min(LIVE.longestRetryMs, LIVE.firstRetryMs * 2 ** Math.max(0, failures));
  return capped * (LIVE.jitterFloor + (1 - LIVE.jitterFloor) * Math.min(1, Math.max(0, random)));
}

function moved(from: Place, to: Place): boolean {
  return Math.abs(from.x - to.x) >= LIVE.stillWithin || Math.abs(from.z - to.z) >= LIVE.stillWithin || Math.abs(from.facing - to.facing) >= LIVE.stillWithin || !sameAct(from.act, to.act);
}

function quietly(work: () => void): void {
  try {
    work();
  } catch {
    return;
  }
}

export function createLive(options: LiveOptions): Live {
  const { clock, timers } = options;
  const listeners: Set<LiveListener> = new Set<LiveListener>();
  let socket: LiveSocket | null = null;
  let voiceChat: boolean = false;
  let speaker: ((frame: RadioFrame) => void) | null = null;
  let welcomed: boolean = false;
  let entered: boolean = false;
  let shown: boolean = false;
  let present: boolean = false;
  let standDown: boolean = false;
  let failures: number = 0;
  let refusals: number = 0;
  let enterAfter: number = Number.NEGATIVE_INFINITY;
  let retry: (() => void) | null = null;
  let sent: Place | null = null;
  let sentAt: number = Number.NEGATIVE_INFINITY;
  let here: Place = { x: 0, z: 0, facing: 0 };
  let hereAt: number | null = null;
  let roaming: boolean | null = null;
  let muted: readonly string[] = [];
  let trading: boolean = false;
  let tradingUnidentified: boolean = false;
  let wayfarer: boolean = false;
  let partying: boolean = false;
  let finding: boolean = false;
  let copying: boolean = false;
  let teleporting: boolean = false;
  let dropping: boolean = false;
  let fxing: boolean = false;
  let elsewhere: boolean = false;

  let supporting: SupporterMark | null = null;
  const emit = (event: LiveEvent): void => {
    if (event.type === 'gone') {
      if (!shown) return;
      shown = false;
    } else if (event.type !== 'release' && event.type !== 'update_notice' && event.type !== 'supporter') {
      shown = true;
    }
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        continue;
      }
    }
  };

  const ownMark = (next: SupporterMark | null): void => {
    if (sameMark(supporting, next)) return;
    supporting = next;
    emit({ type: 'supporter', supporter: next });
  };

  const send = (text: string): boolean => {
    const open: LiveSocket | null = socket;
    if (open === null) return false;
    try {
      return open.send(text);
    } catch {
      return false;
    }
  };

  const drop = (): void => {
    const closing: LiveSocket | null = socket;
    socket = null;
    voiceChat = false;
    welcomed = false;
    trading = false;
    partying = false;
    finding = false;
    copying = false;
    teleporting = false;
    dropping = false;
    fxing = false;
    entered = false;
    present = false;
    sent = null;
    if (closing !== null) quietly((): void => closing.close());
    emit({ type: 'gone' });
  };

  const waitThen = (delay: number): void => {
    retry?.();
    retry = timers.after(delay, (): void => {
      retry = null;
    });
  };

  const backOff = (): void => {
    waitThen(retryDelayMs(failures, options.random()));
    failures += 1;
  };

  const encoder: TextEncoder = new TextEncoder();
  const receive = (frame: ServerFrame, wire: unknown): void => {
    switch (frame.type) {
      case 'radio':
      case 'caption':
        if (voiceChat && !muted.some((name: string): boolean => name.toLowerCase() === frame.name.toLowerCase())) speaker?.(frame);
        return;
      case 'welcome':
        voiceChat = frame.voiceChat === true;
        welcomed = true;
        trading = frame.trade;
        tradingUnidentified = frame.tradeUnidentified === true;
        partying = frame.party;
        finding = frame.finder;
        wayfarer = frame.wayfarer === true;
        copying = frame.copy;
        teleporting = frame.teleport === true;
        dropping = frame.drops === true;
        fxing = frame.fx === true;
        if (frame.claimed) options.play?.claimed();
        failures = 0;
        roaming = frame.roaming !== null;
        ownMark(frame.supporter ?? null);
        if (frame.clientBuild !== undefined) emit({ type: 'release', clientBuild: frame.clientBuild, updateNote: frame.updateNote ?? null });
        if (frame.roaming === null) return;
        send(mutesFrame(muted));
        emit({ type: 'welcome', you: frame.roaming.you, chat: frame.roaming.chat });
        return;
      case 'supporter':
        ownMark(frame.supporter);
        return;
      case 'update_notice':
        emit({ type: 'update_notice', inSeconds: frame.inSeconds, note: frame.note });
        return;
      case 'present':
        refusals = 0;
        present = frame.chat !== null;
        emit({ type: 'present', you: frame.you, players: frame.players.filter((player: LivePlayer): boolean => player.id !== frame.you), chat: frame.chat });
        return;
      case 'said':
        emit({ type: 'said', line: frame.line });
        return;
      case 'whisper':
        emit({ type: 'whisper', dir: frame.dir, with: frame.with, line: frame.line });
        return;
      case 'unsent':
        emit({ type: 'unsent', reason: frame.reason, to: frame.to });
        return;
      case 'thinking':
        emit(frame.wear === undefined ? { type: 'thinking', name: frame.name, on: frame.on } : { type: 'thinking', name: frame.name, on: frame.on, wear: frame.wear });
        return;
      case 'friends':
        emit(frame.event === undefined ? { type: 'friends' } : { type: 'friends', event: frame.event });
        return;
      case 'auction_sold':
        emit({ type: 'auction_sold', item: frame.item, price: frame.price, proceeds: frame.proceeds });
        return;
      case 'trade':
        emit({ type: 'trade', frame: frame.frame });
        return;
      case 'party':
        emit({ type: 'party', frame: frame.frame });
        return;
      case 'copy':
        if (frame.frame.type === 'copy_frame' && frame.frame.frameSeq !== undefined && typeof wire === 'string') emit({ type: 'copy', frame: frame.frame, bytes: encoder.encode(wire).byteLength });
        else emit({ type: 'copy', frame: frame.frame });
        return;
      case 'voice':
        emit({ type: 'voice', frame: frame.frame });
        return;
      case 'teleport':
        emit({ type: 'teleport', frame: frame.frame });
        return;
      case 'drops':
        emit({ type: 'drops', frame: frame.frame });
        return;
      case 'fx':
        emit({ type: 'fx', frame: frame.frame, at: clock() });
        return;
      case 'joined':
        emit({ type: 'joined', player: frame.player });
        return;
      case 'left':
        emit({ type: 'left', id: frame.id });
        return;
      case 'look':
        emit({ type: 'look', id: frame.id, name: frame.name, hero: frame.hero, worn: frame.worn, ...(frame.supporter === undefined ? {} : { supporter: frame.supporter }) });
        return;
      case 'moves':
        emit({ type: 'moves', moves: frame.moves, at: clock() });
        return;
      case 'elsewhere':
        options.play?.replace();
        stopForGood();
        return;
      case 'full':
      case 'replaced':
        standDown = true;
        if (roaming === true) stepOut();
        else drop();
        return;
      case 'refused': {
        const chat: ChatRefusal | null = chatRefusal(frame.reason);
        if (chat !== null) {
          emit({ type: 'refused', reason: chat });
          return;
        }
        entered = false;
        present = false;
        sent = null;
        enterAfter = clock() + retryDelayMs(refusals, options.random());
        refusals += 1;
        return;
      }
    }
  };

  const connect = (): void => {
    const token: string | null = options.token();
    if (token === null) {
      waitThen(LIVE.tokenWaitMs);
      return;
    }
    let opened: LiveSocket | null = null;
    const handlers: SocketHandlers = {
      open(): void {
        if (socket === opened) send(helloFrame(token, options.play?.stamp() ?? null));
      },
      message(data: unknown): void {
        if (socket !== opened) return;
        const frame: ServerFrame | null = readServerFrame(data);
        if (frame !== null) receive(frame, data);
      },
      closed(): void {
        if (socket !== opened) return;
        drop();
        backOff();
      },
    };
    try {
      opened = options.open(liveUrl(options.serverUrl), handlers);
      socket = opened;
    } catch {
      socket = null;
      backOff();
    }
  };

  const stopForGood = (): void => {
    elsewhere = true;
    retry?.();
    retry = null;
    drop();
  };

  const stepOut = (): void => {
    if (!entered && !present) return;
    entered = false;
    present = false;
    sent = null;
    emit({ type: 'away' });
  };

  const leave = (): void => {
    if (entered) send(leaveFrame());
    drop();
    retry?.();
    retry = null;
    failures = 0;
    refusals = 0;
    enterAfter = Number.NEGATIVE_INFINITY;
    standDown = false;
  };

  const stay = (inside: boolean): void => {
    if (elsewhere) return;
    if (standDown && !(roaming === true && !inside)) return;
    if (socket === null) {
      if (retry === null) connect();
      return;
    }
    if (!welcomed) return;
    if (!inside) {
      if (entered) send(leaveFrame());
      stepOut();
      return;
    }
    const now: number = clock();
    if (!entered) {
      if (now < enterAfter) return;
      send(enterFrame(here));
      entered = true;
      sent = here;
      sentAt = now;
      return;
    }
    if (now - sentAt < LIVE.moveEveryMs || (sent !== null && !moved(sent, here))) return;
    send(moveFrame(here, Math.min(now, hereAt ?? now)));
    sent = here;
    sentAt = now;
  };

  options.play?.onReplaced(stopForGood);

  return {
    voice: {
      ready: (channel: VoiceChannel): boolean => voiceChat && (channel === 'party' ? partying : present),
      listen: (listener: (frame: RadioFrame) => void): void => { speaker = listener; },
      select: (channel: VoiceChannel | null): void => {
        if (voiceChat) send(JSON.stringify({ type: 'voice_channel', channel }));
      },
      transmit: (channel, payload): void => {
        if (voiceChat && (socket?.pending?.() ?? 0) < 8192) send(JSON.stringify({ ...payload, channel }));
      },
    },
    update(stand: Stand): void {
      if (elsewhere) return;
      const act: LiveAct | undefined = nextAct(here.act, stand.act, stand.actAt, clock());
      here = act === undefined ? { x: stand.x, z: stand.z, facing: stand.facing } : { x: stand.x, z: stand.z, facing: stand.facing, act };
      hereAt = stand.at ?? null;
      const inside: boolean = stand.zone === LIVE_ZONE;
      if (!inside && standDown && roaming === true) standDown = false;
      if (inside || (stand.zone !== null && roaming !== false)) stay(inside);
      else if (socket !== null || retry !== null || standDown) leave();
    },
    say(text: string, to?: string, item: ChatItemRef | null = null): boolean {
      const line: string | null = sayable(text);
      if (line === null || !(present || (welcomed && roaming === true))) return false;
      send(sayFrame(line, to === undefined || to === '' ? null : to, item));
      return true;
    },
    whisper(to: string, text: string, item: ChatItemRef | null = null): boolean {
      const line: string | null = sayable(text);
      if (line === null || to === '' || !welcomed || roaming !== true) return false;
      send(whisperFrame(to, line, item));
      return true;
    },
    think(to: string, on: boolean, wear: readonly string[] = []): boolean {
      if (to === '' || !welcomed || roaming !== true) return false;
      send(thinkFrame(to, on, wear));
      return true;
    },
    mute(names: readonly string[]): void {
      muted = names;
      if (welcomed && roaming === true) send(mutesFrame(muted));
    },
    canTrade: (): boolean => trading && present,
    canTradeUnidentified: (): boolean => trading && tradingUnidentified,
    trade(frame: string): boolean {
      if (!trading || !present) return false;
      send(frame);
      return true;
    },
    canInviteWayfarer: (): boolean | null => welcomed ? partying && wayfarer : null,
    canParty: (): boolean => welcomed && partying,
    canFind: (): boolean => welcomed && partying && finding,
    party(frame: string): boolean {
      if (!welcomed || !partying) return false;
      return send(frame);
    },
    canCopy: (): boolean => welcomed && copying,
    copy(frame: string): boolean {
      if (!welcomed || !copying) return false;
      return send(frame);
    },
    canTeleport: (): boolean => welcomed && teleporting,
    teleport(frame: string): boolean {
      if (!welcomed || !teleporting) return false;
      return send(frame);
    },
    canDrop: (): boolean => dropping && present,
    drop(frame: string): boolean {
      if (!dropping || !present) return false;
      return send(frame);
    },
    canFx: (): boolean => fxing && present,
    fx(frame: string): boolean {
      if (!fxing || !present) return false;
      return send(frame);
    },
    subscribe(listener: LiveListener): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}
