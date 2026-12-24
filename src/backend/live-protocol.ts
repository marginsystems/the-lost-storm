import type { Fields } from '../../sim/content/read.ts';
import { isFields } from '../../sim/content/read.ts';
import { gestureOf } from '../../sim/content/gestures.ts';
import { readSupporterMark } from '../../sim/content/supporter.ts';
import type { SupporterMark } from '../../sim/content/supporter.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import { COPY_VERSION, readCopyServerFrame } from '../../sim/copy/protocol.ts';
import type { PartyFrame } from '../party/party-protocol.ts';
import { FINDER_VERSION, OFFER_VERSION, PARTY_VERSION, readPartyFrame } from '../party/party-protocol.ts';
import type { TeleportFrame } from '../party/teleport-protocol.ts';
import { readTeleportFrame, TELEPORT_VERSION } from '../party/teleport-protocol.ts';
import type { HideoutDropsFrame } from '../hideout/drops-protocol.ts';
import { HIDEOUT_DROPS_VERSION, readHideoutDropsFrame } from '../hideout/drops-protocol.ts';
import type { HideoutFxFrame } from '../hideout/fx-protocol.ts';
import { HIDEOUT_FX_VERSION, readHideoutFxFrame } from '../hideout/fx-protocol.ts';
import type { TradeFrame, TradeItem } from '../player-trade/trade-protocol.ts';
import { LIVE_TRADE_VERSION, readTradeFrame, readTradeItem, TRADE_UNIDENTIFIED_VERSION } from '../player-trade/trade-protocol.ts';
import type { PlayStamp } from './play.ts';
import type { VoiceFrame } from './voice-protocol.ts';
import { readVoiceFrame, VOICES_VERSION } from './voice-protocol.ts';

export const LIVE_LIMITS: {
  readonly idChars: number;
  readonly nameChars: number;
  readonly baseChars: number;
  readonly wornSlots: number;
  readonly players: number;
  readonly frameChars: number;
  readonly centimetres: number;
  readonly sayChars: number;
  readonly lineChars: number;
  readonly history: number;
  readonly muteFrameChars: number;
  readonly wearItems: number;
  readonly wearChars: number;
} = {
  idChars: 64,
  nameChars: 32,
  baseChars: 64,
  wornSlots: 16,
  players: 400,
  frameChars: 262144,
  centimetres: 100,
  sayChars: 200,
  lineChars: 800,
  history: 200,
  muteFrameChars: 3800,
  wearItems: 8,
  wearChars: 96,
};

export const LIVE_CHAT_VERSION: number = 1;

export const LIVE_ZONE: string = 'hideout';

export type Worn = Readonly<Record<string, string>>;

export interface LiveAct {
  readonly id: string;
  readonly at: number;
}

export interface LivePlayer {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly hero: string | null;
  readonly worn: Worn;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly resident?: true;
  readonly supporter?: SupporterMark;
  readonly act?: LiveAct;
}

export interface LiveMove {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly act?: LiveAct;
  readonly placedAt?: number;
}

export type EnterRefusal = 'no_such_zone' | 'no_character' | 'off_floor';

export type ChatRefusal = 'slow_down' | 'blocked' | 'name_needed' | 'bad_text';

export type Refusal = EnterRefusal | ChatRefusal;

const REFUSALS: readonly Refusal[] = ['no_such_zone', 'no_character', 'off_floor', 'slow_down', 'blocked', 'name_needed', 'bad_text'];

const CHAT_REFUSALS: readonly ChatRefusal[] = ['slow_down', 'blocked', 'name_needed', 'bad_text'];

export function chatRefusal(reason: Refusal): ChatRefusal | null {
  return CHAT_REFUSALS.find((known: ChatRefusal): boolean => known === reason) ?? null;
}

export interface ChatItemRef {
  readonly id: string;
  readonly unidentified?: true;
}

export interface ChatLine {
  readonly id: number;
  readonly from: string | null;
  readonly name: string;
  readonly text: string;
  readonly at: string | null;
  readonly own: boolean | null;
  readonly resident?: true;
  readonly supporter?: SupporterMark;
  readonly voice?: string;
  readonly to?: string;
  readonly item?: TradeItem;
  readonly system?: true;
}

export type WhisperDirection = 'from' | 'to';

export type WhisperRefusal = 'slow_down' | 'bad_text' | 'name_needed' | 'blocked' | 'no_such_player' | 'offline' | 'ignored' | 'self';

const WHISPER_REFUSALS: readonly WhisperRefusal[] = ['slow_down', 'bad_text', 'name_needed', 'blocked', 'no_such_player', 'offline', 'ignored', 'self'];

export interface Welcome {
  readonly you: string;
  readonly chat: readonly ChatLine[];
}

export type FriendEventKind = 'requested' | 'accepted' | 'removed';

export interface FriendEvent {
  readonly kind: FriendEventKind;
  readonly name: string;
}

const FRIEND_EVENTS: readonly FriendEventKind[] = ['requested', 'accepted', 'removed'];

export type VoiceChannel = 'party' | 'nearby';
export type RadioFrame = { readonly type: 'radio'; readonly channel: VoiceChannel; readonly name: string; readonly audio: string }
  | { readonly type: 'caption'; readonly channel: VoiceChannel; readonly name: string; readonly text: string };

export type ServerFrame =
  | RadioFrame
  | { readonly type: 'welcome'; readonly voiceChat?: true; readonly roaming: Welcome | null; readonly trade: boolean; readonly party: boolean; readonly finder: boolean; readonly copy: boolean; readonly claimed: boolean; readonly wayfarer?: true; readonly teleport?: true; readonly drops?: true; readonly fx?: true; readonly tradeUnidentified?: true; readonly supporter?: SupporterMark; readonly clientBuild?: string; readonly updateNote?: string }
  | { readonly type: 'supporter'; readonly supporter: SupporterMark | null }
  | { readonly type: 'update_notice'; readonly inSeconds: number; readonly note: string | null }
  | { readonly type: 'present'; readonly zone: string; readonly you: string; readonly players: readonly LivePlayer[]; readonly chat: readonly ChatLine[] | null }
  | { readonly type: 'said'; readonly line: ChatLine }
  | { readonly type: 'whisper'; readonly dir: WhisperDirection; readonly with: string; readonly line: ChatLine }
  | { readonly type: 'unsent'; readonly reason: WhisperRefusal; readonly to: string }
  | { readonly type: 'thinking'; readonly name: string; readonly on: boolean; readonly wear?: readonly string[] }
  | { readonly type: 'joined'; readonly player: LivePlayer }
  | { readonly type: 'left'; readonly id: string }
  | { readonly type: 'look'; readonly id: string; readonly name: string | null; readonly hero: string | null; readonly worn: Worn; readonly supporter?: SupporterMark }
  | { readonly type: 'moves'; readonly moves: readonly LiveMove[] }
  | { readonly type: 'full' }
  | { readonly type: 'replaced' }
  | { readonly type: 'elsewhere' }
  | { readonly type: 'friends'; readonly event?: FriendEvent }
  | { readonly type: 'auction_sold'; readonly item: TradeItem; readonly price: number; readonly proceeds: number }
  | { readonly type: 'refused'; readonly reason: Refusal }
  | { readonly type: 'trade'; readonly frame: TradeFrame }
  | { readonly type: 'party'; readonly frame: PartyFrame }
  | { readonly type: 'copy'; readonly frame: CopyServerFrame }
  | { readonly type: 'voice'; readonly frame: VoiceFrame }
  | { readonly type: 'teleport'; readonly frame: TeleportFrame }
  | { readonly type: 'drops'; readonly frame: HideoutDropsFrame }
  | { readonly type: 'fx'; readonly frame: HideoutFxFrame };

export interface Place {
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly act?: LiveAct;
}

function shortText(value: unknown, limit: number): string | null {
  return typeof value === 'string' && value !== '' && value.length <= limit ? value : null;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function readAct(id: unknown, at: unknown): LiveAct | null {
  const gesture: string | undefined = gestureOf(id)?.id;
  if (gesture === undefined) return null;
  return { id: gesture, at: typeof at === 'number' && Number.isSafeInteger(at) && at >= 0 ? at : 0 };
}

function withSupporter<T extends object>(value: T, supporter: SupporterMark | null): T & { readonly supporter?: SupporterMark } {
  return supporter === null ? value : { ...value, supporter };
}

function withAct<T extends object>(value: T, act: LiveAct | null): T & { readonly act?: LiveAct } {
  return act === null ? value : { ...value, act };
}

function readHero(value: unknown): string | null | undefined {
  if (value === null) return null;
  return shortText(value, LIVE_LIMITS.baseChars) ?? undefined;
}

function readWorn(value: unknown): Worn | null {
  if (!isFields(value)) return null;
  const entries: [string, unknown][] = Object.entries(value);
  if (entries.length > LIVE_LIMITS.wornSlots) return null;
  const worn: Record<string, string> = {};
  for (const [slot, base] of entries) {
    const id: string | null = shortText(base, LIVE_LIMITS.baseChars);
    if (id === null || slot.length > LIVE_LIMITS.baseChars) return null;
    worn[slot] = id;
  }
  return worn;
}

function readWear(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const list: readonly unknown[] = value;
  return list.slice(0, LIVE_LIMITS.wearItems).flatMap((entry: unknown): string[] => {
    const name: string | null = shortText(entry, LIVE_LIMITS.wearChars);
    return name === null ? [] : [name];
  });
}

export function readPlayer(value: unknown): LivePlayer | null {
  if (!isFields(value)) return null;
  const id: string | null = shortText(value['id'], LIVE_LIMITS.idChars);
  const name: string | null = shortText(value['name'], LIVE_LIMITS.nameChars);
  const hero: string | null | undefined = readHero(value['hero']);
  const worn: Worn | null = readWorn(value['worn']);
  const x: number | null = finite(value['x']);
  const z: number | null = finite(value['z']);
  const facing: number | null = finite(value['facing']);
  const username: string | null = shortText(value['username'], LIVE_LIMITS.nameChars);
  if (id === null || name === null || hero === undefined || worn === null || x === null || z === null || facing === null) return null;
  const player: LivePlayer = withAct({ id, name, username, hero, worn, x, z, facing }, readAct(value['act'], value['actAt']));
  return value['resident'] === true ? { ...player, resident: true } : withSupporter(player, readSupporterMark(value['supporter']));
}

const VOICE_KEY: RegExp = /^[0-9a-f]{64}$/;
const UPDATE_BUILD: RegExp = /^[0-9a-f]{7,40}$/;
const UPDATE_NOTE_CHARS: number = 200;
const UPDATE_SECONDS_MAX: number = 86_400;

function readClientBuild(value: unknown): string | null {
  return typeof value === 'string' && UPDATE_BUILD.test(value) ? value : null;
}

function readUpdateNote(value: unknown): string | null {
  return shortText(value, UPDATE_NOTE_CHARS);
}

export function readLine(value: unknown): ChatLine | null {
  if (!isFields(value)) return null;
  const id: unknown = value['id'];
  const rawFrom: unknown = value['from'];
  const from: string | null = shortText(rawFrom, LIVE_LIMITS.idChars);
  const name: string | null = shortText(value['name'], LIVE_LIMITS.nameChars);
  const text: string | null = shortText(value['text'], LIVE_LIMITS.lineChars);
  const stamp: string | null = shortText(value['at'], LIVE_LIMITS.idChars);
  const at: string | null = stamp !== null && Number.isFinite(Date.parse(stamp)) ? stamp : null;
  const own: unknown = value['own'];
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || (from === null && rawFrom !== null) || name === null || text === null) return null;
  const to: string | null = shortText(value['to'], LIVE_LIMITS.nameChars);
  if (value['system'] === true) {
    const announced: ChatLine = { id, from, name, text, at, own: false, system: true };
    return to === null ? announced : { ...announced, to };
  }
  const linked: TradeItem | null = value['item'] === undefined ? null : readTradeItem(value['item']);
  const line: ChatLine = linked === null ? { id, from, name, text, at, own: typeof own === 'boolean' ? own : null } : { id, from, name, text, at, own: typeof own === 'boolean' ? own : null, item: linked };
  if (value['resident'] !== true) return withSupporter(line, readSupporterMark(value['supporter']));
  const voice: unknown = value['voice'];
  const voiced: ChatLine = typeof voice === 'string' && VOICE_KEY.test(voice) ? { ...line, resident: true, voice } : { ...line, resident: true };
  return to === null ? voiced : { ...voiced, to };
}

function readWelcome(source: Fields): Welcome | null {
  const you: string | null = shortText(source['you'], LIVE_LIMITS.idChars);
  const chat: readonly ChatLine[] | null = readEach(source['chat'], readLine, LIVE_LIMITS.history);
  return you === null || chat === null ? null : { you, chat };
}

function readPlacedAt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function readMove(value: unknown): LiveMove | null {
  if (!Array.isArray(value)) return null;
  const entry: readonly unknown[] = value;
  const id: string | null = shortText(entry[0], LIVE_LIMITS.idChars);
  const x: number | null = finite(entry[1]);
  const z: number | null = finite(entry[2]);
  const facing: number | null = finite(entry[3]);
  if (id === null || x === null || z === null || facing === null) return null;
  const placedAt: number | null = readPlacedAt(entry[6]);
  const move: LiveMove = withAct({ id, x, z, facing }, readAct(entry[4], entry[5]));
  return placedAt === null ? move : { ...move, placedAt };
}

function readEach<T>(value: unknown, read: (entry: unknown) => T | null, limit: number = LIVE_LIMITS.players): readonly T[] | null {
  if (!Array.isArray(value)) return null;
  const list: readonly unknown[] = value;
  return list.slice(-limit).flatMap((entry: unknown): T[] => {
    const found: T | null = read(entry);
    return found === null ? [] : [found];
  });
}

function readFriendEvent(value: unknown): FriendEvent | null {
  if (!isFields(value)) return null;
  const kind: FriendEventKind | undefined = FRIEND_EVENTS.find((known: FriendEventKind): boolean => known === value['kind']);
  const name: string | null = shortText(value['name'], LIVE_LIMITS.nameChars);
  return kind === undefined || name === null ? null : { kind, name };
}

function readFields(source: Fields): ServerFrame | null {
  switch (source['type']) {
    case 'radio':
    case 'caption': {
      const channel = source['channel'];
      const name = shortText(source['name'], LIVE_LIMITS.nameChars);
      if ((channel !== 'party' && channel !== 'nearby') || name === null) return null;
      if (source['type'] === 'caption') {
        const text = shortText(source['text'], 240);
        return text === null ? null : { type: 'caption', channel, name, text };
      }
      const audio = source['audio'];
      return typeof audio === 'string' && /^[A-Za-z0-9+/]{854}==$/.test(audio) ? { type: 'radio', channel, name, audio } : null;
    }
    case 'welcome': {
      const clientBuild: string | null = readClientBuild(source['clientBuild']);
      const updateNote: string | null = readUpdateNote(source['updateNote']);
      const supporter: SupporterMark | null = readSupporterMark(source['supporter']);
      return {
        type: 'welcome',
        roaming: readWelcome(source),
        ...(source['voiceChat'] === 1 ? { voiceChat: true } : {}),
        trade: source['trade'] === LIVE_TRADE_VERSION,
        party: source['party'] === PARTY_VERSION,
        finder: source['finder'] === FINDER_VERSION,
        copy: source['copy'] === COPY_VERSION,
        claimed: source['claimed'] === true,
        ...(source['wayfarer'] === 1 ? { wayfarer: true } : {}),
        ...(source['teleport'] === TELEPORT_VERSION ? { teleport: true } : {}),
        ...(source['drops'] === HIDEOUT_DROPS_VERSION ? { drops: true } : {}),
        ...(source['fx'] === HIDEOUT_FX_VERSION ? { fx: true } : {}),
        ...(source['tradeUnidentified'] === TRADE_UNIDENTIFIED_VERSION ? { tradeUnidentified: true } : {}),
        ...(supporter === null ? {} : { supporter }),
        ...(clientBuild === null ? {} : { clientBuild }),
        ...(updateNote === null ? {} : { updateNote }),
      };
    }
    case 'supporter':
      return { type: 'supporter', supporter: readSupporterMark(source['supporter']) };
    case 'update_notice': {
      const inSeconds: unknown = source['inSeconds'];
      if (typeof inSeconds !== 'number' || !Number.isSafeInteger(inSeconds) || inSeconds < 0 || inSeconds > UPDATE_SECONDS_MAX) return null;
      const rawNote: unknown = source['note'];
      const note: string | null = rawNote === undefined || rawNote === null ? null : readUpdateNote(rawNote);
      if (rawNote !== undefined && rawNote !== null && note === null) return null;
      return { type: 'update_notice', inSeconds, note };
    }
    case 'full':
      return { type: 'full' };
    case 'replaced':
      return { type: 'replaced' };
    case 'elsewhere':
      return { type: 'elsewhere' };
    case 'party_wayfarer_pose': {
      const zone: string | null = shortText(source['zone'], LIVE_LIMITS.idChars);
      const player: LivePlayer | null = readPlayer(source['player']);
      const placedAt: number | null = readPlacedAt(source['placedAt']);
      if (zone === null || player?.resident !== true) return null;
      return { type: 'party', frame: placedAt === null ? { type: 'party_wayfarer_pose', zone, player } : { type: 'party_wayfarer_pose', zone, player, placedAt } };
    }
    case 'friends': {
      const event: FriendEvent | null = readFriendEvent(source['event']);
      return event === null ? { type: 'friends' } : { type: 'friends', event };
    }
    case 'auction_sold': {
      const item: TradeItem | null = readTradeItem(source['item']);
      const price: number | null = readPlacedAt(source['price']);
      const proceeds: number | null = readPlacedAt(source['proceeds']);
      return item === null || price === null || proceeds === null ? null : { type: 'auction_sold', item, price, proceeds };
    }
    case 'present': {
      const zone: string | null = shortText(source['zone'], LIVE_LIMITS.idChars);
      const you: string | null = shortText(source['you'], LIVE_LIMITS.idChars);
      const players: readonly LivePlayer[] | null = readEach(source['players'], readPlayer);
      const chat: readonly ChatLine[] | null = readEach(source['chat'], readLine, LIVE_LIMITS.history);
      return zone === null || you === null || players === null ? null : { type: 'present', zone, you, players, chat };
    }
    case 'said': {
      const line: ChatLine | null = readLine(source['line']);
      return line === null ? null : { type: 'said', line };
    }
    case 'whisper': {
      const dir: unknown = source['dir'];
      const other: string | null = shortText(source['with'], LIVE_LIMITS.nameChars);
      const line: ChatLine | null = readLine(source['line']);
      return (dir !== 'from' && dir !== 'to') || other === null || line === null ? null : { type: 'whisper', dir, with: other, line };
    }
    case 'unsent': {
      const reason: WhisperRefusal | undefined = WHISPER_REFUSALS.find((known: WhisperRefusal): boolean => known === source['reason']);
      const to: string | null = shortText(source['to'], LIVE_LIMITS.nameChars);
      return reason === undefined || to === null ? null : { type: 'unsent', reason, to };
    }
    case 'thinking': {
      const name: string | null = shortText(source['name'], LIVE_LIMITS.nameChars);
      const on: unknown = source['on'];
      if (name === null || typeof on !== 'boolean') return null;
      const wear: readonly string[] = readWear(source['wear']);
      return wear.length === 0 ? { type: 'thinking', name, on } : { type: 'thinking', name, on, wear };
    }
    case 'joined': {
      const player: LivePlayer | null = readPlayer(source['player']);
      return player === null ? null : { type: 'joined', player };
    }
    case 'left': {
      const id: string | null = shortText(source['id'], LIVE_LIMITS.idChars);
      return id === null ? null : { type: 'left', id };
    }
    case 'look': {
      const id: string | null = shortText(source['id'], LIVE_LIMITS.idChars);
      const hero: string | null | undefined = readHero(source['hero']);
      const worn: Worn | null = readWorn(source['worn']);
      const named: boolean = source['name'] !== undefined;
      const name: string | null = named ? shortText(source['name'], LIVE_LIMITS.nameChars) : null;
      return id === null || hero === undefined || worn === null || (named && name === null) ? null : withSupporter({ type: 'look' as const, id, name, hero, worn }, readSupporterMark(source['supporter']));
    }
    case 'moves': {
      const moves: readonly LiveMove[] | null = readEach(source['players'], readMove);
      return moves === null ? null : { type: 'moves', moves };
    }
    case 'refused': {
      const reason: Refusal | undefined = REFUSALS.find((known: Refusal): boolean => known === source['reason']);
      return reason === undefined ? null : { type: 'refused', reason };
    }
    default: {
      const voice: VoiceFrame | null = readVoiceFrame(source, readLine);
      if (voice !== null) return { type: 'voice', frame: voice };
      const party: PartyFrame | null = readPartyFrame(source, readLine);
      if (party !== null) return { type: 'party', frame: party };
      const copy: CopyServerFrame | null = readCopyServerFrame(source);
      if (copy !== null) return { type: 'copy', frame: copy };
      const teleport: TeleportFrame | null = readTeleportFrame(source);
      if (teleport !== null) return { type: 'teleport', frame: teleport };
      const drops: HideoutDropsFrame | null = readHideoutDropsFrame(source);
      if (drops !== null) return { type: 'drops', frame: drops };
      const fx: HideoutFxFrame | null = readHideoutFxFrame(source);
      if (fx !== null) return { type: 'fx', frame: fx };
      const frame: TradeFrame | null = readTradeFrame(source);
      return frame === null ? null : { type: 'trade', frame };
    }
  }
}

export function readServerFrame(data: unknown): ServerFrame | null {
  if (typeof data !== 'string' || data.length > LIVE_LIMITS.frameChars) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  return isFields(parsed) ? readFields(parsed) : null;
}

export function helloFrame(token: string, play: PlayStamp | null = null): string {
  const base = { type: 'hello', token, chat: LIVE_CHAT_VERSION, trade: LIVE_TRADE_VERSION, party: PARTY_VERSION, offers: OFFER_VERSION, copy: COPY_VERSION, voices: VOICES_VERSION, teleport: TELEPORT_VERSION, drops: HIDEOUT_DROPS_VERSION, fx: HIDEOUT_FX_VERSION };
  if (play === null) return JSON.stringify(base);
  if (play.claim) return JSON.stringify({ ...base, play: play.id, claim: true });
  return JSON.stringify({ ...base, play: play.id });
}

function rounded(value: number): number {
  return Math.round(value * LIVE_LIMITS.centimetres) / LIVE_LIMITS.centimetres;
}

function actFields(act: LiveAct | undefined): { readonly act?: string; readonly actAt?: number } {
  return act === undefined ? {} : { act: act.id, actAt: act.at };
}

export function enterFrame(place: Place): string {
  return JSON.stringify({ type: 'enter', zone: LIVE_ZONE, x: rounded(place.x), z: rounded(place.z), facing: rounded(place.facing), ...actFields(place.act) });
}

export function moveFrame(place: Place, sentAt?: number): string {
  const sent: { readonly t?: number } = sentAt !== undefined && Number.isFinite(sentAt) && sentAt >= 0 ? { t: Math.round(sentAt) } : {};
  return JSON.stringify({ type: 'move', x: rounded(place.x), z: rounded(place.z), facing: rounded(place.facing), ...actFields(place.act), ...sent });
}

export function nextAct(previous: LiveAct | undefined, id: string | null | undefined, at: number | undefined, now: number): LiveAct | undefined {
  const gesture: string | undefined = gestureOf(id)?.id;
  if (gesture === undefined) return undefined;
  if (at !== undefined && Number.isFinite(at) && at >= 0) return { id: gesture, at: Math.min(Number.MAX_SAFE_INTEGER, Math.round(at)) };
  return previous?.id === gesture ? previous : { id: gesture, at: Math.max(0, Math.round(now)) };
}

export function sameAct(one: LiveAct | undefined, other: LiveAct | undefined): boolean {
  return one?.id === other?.id && one?.at === other?.at;
}

export function sayable(text: string): string | null {
  const trimmed: string = text.trim();
  return trimmed === '' || trimmed.replaceAll(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '_').length > LIVE_LIMITS.sayChars ? null : trimmed;
}

export function sayFrame(text: string, to: string | null = null, item: ChatItemRef | null = null): string {
  return JSON.stringify({ type: 'say', text, ...(to === null ? {} : { to }), ...(item === null ? {} : { item }) });
}

export function whisperFrame(to: string, text: string, item: ChatItemRef | null = null): string {
  return JSON.stringify({ type: 'whisper', to, text, ...(item === null ? {} : { item }) });
}

export function thinkFrame(to: string, on: boolean, wear: readonly string[] = []): string {
  const named: readonly string[] = readWear(wear);
  return JSON.stringify({ type: 'thinking', to, on, ...(named.length === 0 ? {} : { wear: named }) });
}

export function mutesFrame(names: readonly string[]): string {
  const kept: string[] = [];
  for (const name of names.toReversed()) {
    if (name === '' || name.length > LIVE_LIMITS.nameChars) continue;
    if (JSON.stringify({ type: 'mutes', names: [name, ...kept] }).length > LIVE_LIMITS.muteFrameChars) break;
    kept.unshift(name);
  }
  return JSON.stringify({ type: 'mutes', names: kept });
}

export function leaveFrame(): string {
  return JSON.stringify({ type: 'leave' });
}

export function liveUrl(serverUrl: string): string {
  return `${serverUrl.replace(/^http/, 'ws')}/v1/live`;
}
