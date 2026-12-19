import { key, t, tn } from '../../sim/text/translate.ts';
import type { FriendsList } from '../backend/api.ts';
import type { OnlineList, OnlinePlayer } from '../backend/online-api.ts';
import type { FriendRow } from '../hideout/friends.ts';
import { friendRows } from '../hideout/friends.ts';

export const SOCIAL = {
  openEveryMs: 15_000,
  playEveryMs: 30_000,
  title: key('Players'),
  online: key('Online'),
  friends: key('Friends'),
  alone: key('No one else is in play right now.'),
  looking: key('Looking for players…'),
  unreached: key('The list is out of reach right now.'),
  noFriends: key('No friends yet. Add one by name, or click a name in chat.'),
  inPlay: key('In play'),
  offline: key('Offline'),
  you: key('You'),
  friend: key('Friend'),
} as const;

export type SocialTab = 'online' | 'friends';

export type PersonKind = 'you' | 'player' | 'friend' | 'incoming' | 'outgoing';

export interface Person {
  readonly key: string;
  readonly kind: PersonKind;
  readonly name: string;
  readonly online: boolean;
  readonly level: number | null;
  readonly zone: string | null;
}

export type ZoneNames = (zone: string) => string | null;

function kindOf(player: OnlinePlayer): PersonKind {
  if (player.you) return 'you';
  return player.friend ? 'friend' : 'player';
}

export function onlinePeople(list: OnlineList | null): readonly Person[] {
  if (list === null) return [];
  return list.players.map((player: OnlinePlayer): Person => ({ key: player.name.toLowerCase(), kind: kindOf(player), name: player.name, online: true, level: player.level, zone: player.zone }));
}

export function friendPeople(friends: FriendsList | null, online: OnlineList | null): readonly Person[] {
  const levels: ReadonlyMap<string, number> = new Map<string, number>((online?.players ?? []).map((player: OnlinePlayer): [string, number] => [player.name.toLowerCase(), player.level]));
  return friendRows(friends).map((row: FriendRow): Person => ({ key: row.key, kind: row.kind, name: row.name, online: row.online, level: row.online ? (levels.get(row.name.toLowerCase()) ?? null) : null, zone: row.zone }));
}

export function onlineTotal(list: OnlineList | null): number | null {
  return list === null ? null : list.players.length + list.more + list.visitors;
}

export function friendsOnline(friends: FriendsList | null): number {
  return friendRows(friends).filter((row: FriendRow): boolean => row.kind === 'friend' && row.online).length;
}

export function personPlace(person: Person, zoneName: ZoneNames): string {
  switch (person.kind) {
    case 'incoming':
      return t('asks to be friends');
    case 'outgoing':
      return t('request sent');
    case 'you':
    case 'player':
    case 'friend':
      break;
  }
  if (!person.online) return t(SOCIAL.offline);
  const place: string = (person.zone === null ? null : zoneName(person.zone)) ?? t(SOCIAL.inPlay);
  return person.level === null ? place : t('Level {level} · {zone}', { level: person.level, zone: place });
}

export function unlistedText(list: OnlineList | null): string {
  if (list === null) return '';
  if (list.more > 0) return tn('and {count} more player', 'and {count} more players', list.more + list.visitors);
  return list.visitors > 0 ? tn('and {count} player without a name yet', 'and {count} players without a name yet', list.visitors) : '';
}

export function onlineNote(list: OnlineList | null, failed: boolean): string {
  if (list === null) return failed ? t(SOCIAL.unreached) : t(SOCIAL.looking);
  return list.players.some((player: OnlinePlayer): boolean => !player.you) || list.visitors > 0 ? '' : t(SOCIAL.alone);
}

export function dueOnline(now: number, askedAt: number | null, open: boolean): boolean {
  return askedAt === null || now - askedAt >= (open ? SOCIAL.openEveryMs : SOCIAL.playEveryMs);
}
