import type { FriendEntry, FriendsList, FriendsResult } from '../backend/api.ts';
import { tn } from '../../sim/text/translate.ts';

export interface FriendsState {
  readonly list: FriendsList | null;
  readonly available: boolean;
  readonly loading: boolean;
  readonly again: boolean;
}

export interface FriendsStep {
  readonly state: FriendsState;
  readonly fetch: boolean;
}

export type FriendRowKind = 'incoming' | 'friend' | 'outgoing';

export interface FriendRow {
  readonly key: string;
  readonly kind: FriendRowKind;
  readonly name: string;
  readonly online: boolean;
  readonly zone: string | null;
}

export const NO_FRIENDS: FriendsState = { list: null, available: true, loading: false, again: false };

export function wantFriends(state: FriendsState): FriendsStep {
  if (!state.available) return { state, fetch: false };
  if (state.loading) return { state: { ...state, again: true }, fetch: false };
  return { state: { ...state, loading: true, again: false }, fetch: true };
}

export function friendsFetched(state: FriendsState, result: FriendsResult): FriendsStep {
  switch (result.kind) {
    case 'unsupported':
      return { state: { list: null, available: false, loading: false, again: false }, fetch: false };
    case 'ok':
    case 'failed': {
      const list: FriendsList | null = result.kind === 'ok' ? result.list : state.list;
      const settled: FriendsState = { list, available: true, loading: false, again: false };
      return state.again ? wantFriends(settled) : { state: settled, fetch: false };
    }
  }
  return { state, fetch: false };
}

function byName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base' });
}

function row(kind: FriendRowKind, name: string, here: boolean, online: boolean, zone: string | null): FriendRow {
  return { key: `${kind}:${name.toLowerCase()}`, kind, name, online, zone };
}

function isOnline(entry: FriendEntry): boolean {
  return entry.here || entry.online === true;
}

function byPresence(a: FriendEntry, b: FriendEntry): number {
  if (a.here !== b.here) return a.here ? -1 : 1;
  const aOnline: boolean = isOnline(a);
  const bOnline: boolean = isOnline(b);
  if (aOnline !== bOnline) return aOnline ? -1 : 1;
  return byName(a.name, b.name);
}

export function friendRows(list: FriendsList | null): readonly FriendRow[] {
  if (list === null) return [];
  const friends: readonly FriendEntry[] = list.friends.toSorted(byPresence);
  return [
    ...list.incoming.toSorted(byName).map((name: string): FriendRow => row('incoming', name, false, false, null)),
    ...friends.map((entry: FriendEntry): FriendRow => row('friend', entry.name, entry.here, isOnline(entry), entry.zone ?? (entry.here ? 'hideout' : null))),
    ...list.outgoing.toSorted(byName).map((name: string): FriendRow => row('outgoing', name, false, false, null)),
  ];
}

export interface FriendPresenceChange {
  readonly name: string;
  readonly online: boolean;
}

export function friendPresenceChanges(prev: FriendsList | null, next: FriendsList | null): readonly FriendPresenceChange[] {
  if (prev === null || next === null) return [];
  const before: Map<string, boolean> = new Map<string, boolean>();
  for (const entry of prev.friends) before.set(entry.name.toLowerCase(), isOnline(entry));
  const changes: FriendPresenceChange[] = [];
  for (const entry of next.friends) {
    const wasOnline: boolean | undefined = before.get(entry.name.toLowerCase());
    if (wasOnline === undefined) continue;
    const nowOnline: boolean = isOnline(entry);
    if (wasOnline !== nowOnline) changes.push({ name: entry.name, online: nowOnline });
  }
  return changes;
}

export function friendsSummary(list: FriendsList | null): string {
  if (list === null) return '';
  const here: number = list.friends.filter((entry: FriendEntry): boolean => entry.here).length;
  const online: number = list.friends.filter(isOnline).length;
  const asking: number = list.incoming.length;
  if (online > here) {
    if (asking > 0) return tn('{online} online · {count} request', '{online} online · {count} requests', asking, { online });
    return tn('{count} online', '{count} online', online);
  }
  if (here > 0 && asking > 0) return tn('{here} here · {count} request', '{here} here · {count} requests', asking, { here });
  if (here > 0) return tn('{count} here', '{count} here', here);
  if (asking > 0) return tn('{count} request', '{count} requests', asking);
  return '';
}
