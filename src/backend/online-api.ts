import { isFields } from '../../sim/content/read.ts';
import { exchange, headers } from './api.ts';
import type { Answer, FetchFn } from './api.ts';
import { missingRoute } from './hideout-api.ts';

export interface OnlinePlayer {
  readonly name: string;
  readonly level: number;
  readonly zone: string | null;
  readonly friend: boolean;
  readonly you: boolean;
}

export interface OnlineList {
  readonly players: readonly OnlinePlayer[];
  readonly more: number;
  readonly visitors: number;
}

export type OnlineResult = { readonly kind: 'ok'; readonly list: OnlineList } | { readonly kind: 'unsupported' } | { readonly kind: 'failed' };

export type PrivacyResult = { readonly kind: 'ok'; readonly appearOffline: boolean } | { readonly kind: 'unsupported' } | { readonly kind: 'failed' };

export interface OnlineApi {
  online(token: string, signal: AbortSignal): Promise<OnlineResult>;
  privacy(token: string, signal: AbortSignal): Promise<PrivacyResult>;
  appearOffline(token: string, hidden: boolean, signal: AbortSignal): Promise<PrivacyResult>;
}

export const ONLINE_LIMITS: { readonly nameChars: number; readonly zoneChars: number; readonly players: number } = { nameChars: 32, zoneChars: 64, players: 100 };

function readCount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function readPlayer(value: unknown): OnlinePlayer | null {
  if (!isFields(value)) return null;
  const name: unknown = value['name'];
  const level: unknown = value['level'];
  const zone: unknown = value['zone'];
  if (typeof name !== 'string' || name === '' || name.length > ONLINE_LIMITS.nameChars) return null;
  if (typeof level !== 'number' || !Number.isSafeInteger(level) || level < 1) return null;
  return {
    name,
    level,
    zone: typeof zone === 'string' && zone !== '' && zone.length <= ONLINE_LIMITS.zoneChars ? zone : null,
    friend: value['friend'] === true,
    you: value['you'] === true,
  };
}

export function readOnlineList(body: unknown): OnlineList | null {
  if (!isFields(body)) return null;
  const players: unknown = body['players'];
  if (!Array.isArray(players)) return null;
  const rows: readonly unknown[] = players;
  return {
    players: rows.slice(0, ONLINE_LIMITS.players).flatMap((row: unknown): OnlinePlayer[] => {
      const player: OnlinePlayer | null = readPlayer(row);
      return player === null ? [] : [player];
    }),
    more: readCount(body['more']),
    visitors: readCount(body['visitors']),
  };
}

function wentWell(answer: Answer): boolean {
  return answer.status >= 200 && answer.status < 300;
}

export function onlineResultOf(answer: Answer | null): OnlineResult {
  if (answer === null) return { kind: 'failed' };
  if (missingRoute(answer)) return { kind: 'unsupported' };
  const list: OnlineList | null = wentWell(answer) ? readOnlineList(answer.body) : null;
  return list === null ? { kind: 'failed' } : { kind: 'ok', list };
}

export function privacyResultOf(answer: Answer | null): PrivacyResult {
  if (answer === null) return { kind: 'failed' };
  if (missingRoute(answer)) return { kind: 'unsupported' };
  const hidden: unknown = wentWell(answer) && isFields(answer.body) ? answer.body['appearOffline'] : null;
  return typeof hidden === 'boolean' ? { kind: 'ok', appearOffline: hidden } : { kind: 'failed' };
}

export function createOnlineApi(baseUrl: string, fetchFn: FetchFn): OnlineApi {
  return {
    async online(token: string, signal: AbortSignal): Promise<OnlineResult> {
      return onlineResultOf(await exchange(fetchFn, `${baseUrl}/v1/online`, { method: 'GET', headers: headers(token), signal }));
    },
    async privacy(token: string, signal: AbortSignal): Promise<PrivacyResult> {
      return privacyResultOf(await exchange(fetchFn, `${baseUrl}/v1/privacy`, { method: 'GET', headers: headers(token), signal }));
    },
    async appearOffline(token: string, hidden: boolean, signal: AbortSignal): Promise<PrivacyResult> {
      return privacyResultOf(await exchange(fetchFn, `${baseUrl}/v1/privacy`, { method: 'PUT', headers: headers(token), body: JSON.stringify({ appearOffline: hidden }), signal }));
    },
  };
}
