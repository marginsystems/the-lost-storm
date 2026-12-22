import type { ChatLanguage } from './chat-language.ts';
import type { Content } from '../../sim/content/types.ts';
import { isUnidentified } from '../../sim/identify.ts';
import { itemName } from '../../sim/items.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { FriendResult, FriendsResult, NameRefusal, NameResult } from '../backend/api.ts';
import type { HideoutServer } from '../backend/browser.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { ChatItemRef, ChatLine } from '../backend/live-protocol.ts';
import { sayable } from '../backend/live-protocol.ts';
import { nameProblem, NAME_MESSAGES, tidyName } from '../lobby/lobby-model.ts';
import { createBrowserStore } from '../storage.ts';
import type { PartyFlow } from '../party/party-flow.ts';
import { inviteWayfarer } from './wayfarer-trip.ts';
import type { WayfarerInvite } from './wayfarer-trip.ts';
import type { ChatAction, ChatState, ChatStep } from './chat.ts';
import { bringsBacklog } from './chat-fold.ts';
import { addNote, CHAT_WORDS, command, EMPTY_CHAT, friendText, GENERAL, PARTY, receive, renameText, target, think } from './chat.ts';
import { CHAT_THINKING } from './chat-thinking.ts';
import { parseChat } from './chat-command.ts';
import type { ChatItemHooks, ChatView, Submitted } from './chat-view.ts';
import { createChatView } from './chat-view.ts';
import { CHAT_MINIMIZE } from './chat-minimize.ts';
import type { FriendsState, FriendsStep } from './friends.ts';
import { friendPresenceChanges, friendsFetched, NO_FRIENDS, wantFriends } from './friends.ts';
import type { FriendsView } from './friends-view.ts';
import { createFriendsView } from './friends-view.ts';
import type { OneOpen } from '../hud/one-open.ts';
import { createOneOpen } from '../hud/one-open.ts';
import type { Mutes } from './mute.ts';
import type { SocialToasts } from './social-toasts.ts';
import { key, t } from '../../sim/text/translate.ts';

export const HIDEOUT_CHAT = { requestMs: 6000, friendsPollMs: 30_000, hintKey: 'the-lost-storm.chat-hint.v2', unsentText: key('Not connected. Try again in a moment.'), longText: key('That is too long to send.'), noParties: key('Parties are not available here.') } as const;

export interface HideoutChat {
  handle(event: LiveEvent): void;
  frame(playing: boolean, inHideout: boolean): void;
  openDirect(name: string): void;
  linkItem(item: ItemInstance): boolean;
  friends(): FriendsState;
  onFriends(listener: (state: FriendsState) => void): void;
  befriend(name: string): Promise<FriendResult>;
  accept(name: string): Promise<FriendResult>;
  unfriend(name: string): Promise<void>;
  refreshFriends(): void;
  mutesChanged(): void;
  notice(text: string): void;
  readonly partiesSlot: HTMLElement;
  readonly language: ChatLanguage;
  readonly talkSlot: HTMLElement;
  readonly panels: OneOpen;
  draft(text: string): void;
  open(): boolean;
}

function signal(): AbortSignal {
  return AbortSignal.timeout(HIDEOUT_CHAT.requestMs);
}

export type PickName = (name: string, line: ChatLine | null, anchor: HTMLElement, own: boolean) => void;

export type ChatParty = Pick<PartyFlow, 'available' | 'say' | 'invite' | 'kick' | 'lead' | 'leave' | 'onNote'>;

export interface ChatSocial {
  readonly toasts: SocialToasts;
  readonly teleport: (name: string) => boolean;
  readonly canTeleport: () => boolean;
  readonly zoneName: (zone: string) => string | null;
  readonly openFriends: () => void;
  readonly friendsOpen: () => boolean;
  readonly content?: Content;
  readonly items?: ChatItemHooks;
}

type Sendable = Exclude<ChatAction, { readonly kind: 'none' | 'wayfarer_invite' | 'teleport' }>;

function textOf(action: Sendable): string | null {
  switch (action.kind) {
    case 'say':
    case 'whisper':
    case 'party_say':
      return action.text;
    case 'party_invite':
    case 'party_kick':
    case 'party_lead':
    case 'party_leave':
      return null;
  }
  return null;
}

export function startHideoutChat(server: HideoutServer, root: HTMLElement, canFocus: () => boolean, mutes: Mutes, pick: PickName, party: ChatParty, social?: ChatSocial): HideoutChat {
  let state: ChatState = EMPTY_CHAT;
  let present: boolean = false;
  let shown: boolean = false;
  let thinkingTimer: number | undefined;
  let opened: boolean = false;
  let friends: FriendsState = NO_FRIENDS;
  let friendsRefreshedAt: number = 0;
  let pendingItem: { readonly ref: ChatItemRef; readonly token: string } | null = null;
  const friendListeners: ((state: FriendsState) => void)[] = [];
  const store = createBrowserStore();
  server.live.mute(mutes.list());
  const show = (next: ChatState, backlog: boolean = false): void => {
    state = next;
    view.render(state, backlog);
  };
  const note = (text: string): void => {
    show(addNote(state, text));
  };
  const message = (name: string): void => {
    if (state.scope !== 'everyone') {
      note(t(CHAT_WORDS.noWhispers));
      return;
    }
    show(target(state, { kind: 'whisper', name }));
    view.focus();
  };
  const dispatch = (action: Sendable, linked: ChatItemRef | null): boolean => {
    switch (action.kind) {
      case 'say':
        return server.live.say(action.text, undefined, linked);
      case 'whisper':
        return server.live.whisper(action.to, action.text, linked);
      case 'party_say':
        return party.say(action.text, linked);
      case 'party_invite':
        return party.invite(action.name);
      case 'party_kick':
        return party.kick(action.name);
      case 'party_lead':
        return party.lead(action.name);
      case 'party_leave':
        return party.leave();
    }
    return false;
  };
  const submit = (raw: string): Submitted => {
    const linked: ChatItemRef | null = pendingItem !== null && raw.includes(pendingItem.token) ? pendingItem.ref : null;
    const step: ChatStep = command(state, parseChat(raw, state.names));
    show(step.state);
    if (step.action.kind === 'none') {
      pendingItem = null;
      return { clear: true, keepOpen: step.keepOpen };
    }
    if (step.action.kind === 'wayfarer_invite') {
      const result: WayfarerInvite = inviteWayfarer(server.live);
      if (result === 'unavailable') note(t('The Wayfarer is unavailable for travel on this server.'));
      if (result === 'unsent') note(t(HIDEOUT_CHAT.unsentText));
      if (result !== 'unsent') pendingItem = null;
      return { clear: result !== 'unsent', keepOpen: result === 'unsent' };
    }
    if (step.action.kind === 'teleport') {
      pendingItem = null;
      if (social === undefined) {
        note(t('Friend teleport is not available on this server.'));
        return { clear: true, keepOpen: false };
      }
      social.teleport(step.action.name);
      return { clear: true, keepOpen: false };
    }
    const words: string | null = textOf(step.action);
    if (words !== null && sayable(words) === null) {
      note(t(HIDEOUT_CHAT.longText));
      return { clear: false, keepOpen: true };
    }
    if (dispatch(step.action, linked)) {
      pendingItem = null;
      return { clear: true, keepOpen: false };
    }
    if (step.action.kind.startsWith('party_') && !party.available()) {
      pendingItem = null;
      note(t(HIDEOUT_CHAT.noParties));
      return { clear: true, keepOpen: false };
    }
    note(t(HIDEOUT_CHAT.unsentText));
    return { clear: false, keepOpen: true };
  };
  const showFriends = (next: FriendsState): void => {
    if (social !== undefined && friends.list !== null && next.list !== null && next.list !== friends.list) {
      for (const change of friendPresenceChanges(friends.list, next.list)) {
        social.toasts.note({
          key: `friend-presence:${change.name.toLowerCase()}`,
          tone: 'friend',
          title: change.online ? t('{name} came online', { name: change.name }) : t('{name} went offline', { name: change.name }),
        });
      }
    }
    friends = next;
    friendsView.render(friends);
    for (const listener of friendListeners) listener(friends);
  };
  const fetchFriends = async (): Promise<void> => {
    const token: string | null = server.token();
    const result: FriendsResult = token === null ? { kind: 'failed' } : await server.api.friends(token, signal());
    const step: FriendsStep = friendsFetched(friends, result);
    showFriends(step.state);
    if (step.fetch) void fetchFriends();
  };
  const refreshFriends = (): void => {
    friendsRefreshedAt = Date.now();
    const step: FriendsStep = wantFriends(friends);
    showFriends(step.state);
    if (step.fetch) void fetchFriends();
  };
  const settleFriend = (result: FriendResult, name: string): void => {
    if (result.kind === 'unsupported') showFriends(friendsFetched(friends, { kind: 'unsupported' }).state);
    else refreshFriends();
    if (result.kind === 'ok') {
      if (result.state === 'friends') {
        social?.toasts.dismiss(`friend-req:${name.toLowerCase()}`);
        if (social !== undefined) social.toasts.note({ key: `friend-ok:${name.toLowerCase()}`, tone: 'friend', title: t('You and {name} are now friends', { name }), detail: t('You can whisper or teleport to each other') });
        else note(friendText(result, name));
      } else if (result.state === 'requested') {
        if (social !== undefined) social.toasts.note({ key: `friend-sent:${name.toLowerCase()}`, tone: 'friend', title: t('Friend request sent to {name}', { name }) });
        else note(friendText(result, name));
      }
      return;
    }
    note(friendText(result, name));
  };
  const befriend = async (name: string): Promise<FriendResult> => {
    const token: string | null = server.token();
    const result: FriendResult = token === null ? { kind: 'failed' } : await server.api.befriend(token, name, signal());
    settleFriend(result, name);
    return result;
  };
  const accept = async (name: string): Promise<FriendResult> => {
    const token: string | null = server.token();
    const result: FriendResult = token === null ? { kind: 'failed' } : await server.api.accept(token, name, signal());
    settleFriend(result, name);
    return result;
  };
  const remove = async (name: string): Promise<void> => {
    const token: string | null = server.token();
    settleFriend(token === null ? { kind: 'failed' } : await server.api.remove(token, name, signal()), name);
  };
  const rename = async (raw: string): Promise<void> => {
    const name: string = tidyName(raw);
    const problem: NameRefusal | null = nameProblem(name);
    if (problem !== null) {
      note(t(NAME_MESSAGES[problem]));
      return;
    }
    const token: string | null = server.token();
    const result: NameResult = token === null ? { kind: 'retry', afterMs: null } : await server.lobby.rename(token, name, signal());
    note(renameText(result));
  };
  const view: ChatView = createChatView({
    root,
    events: window,
    mutes,
    minimize: {
      stored: store.read(CHAT_MINIMIZE.storeKey),
      save: (value: string): void => {
        store.write(CHAT_MINIMIZE.storeKey, value);
      },
    },
    ...(social?.items === undefined ? {} : { items: social.items }),
    submit,
    speakTo: message,
    pick,
    general: (): void => {
      show(target(state, GENERAL));
      view.focus();
    },
    party: (): void => {
      show(target(state, PARTY));
      view.focus();
    },
    canFocus,
    rename: (name: string): void => void rename(name),
  });
  const panels: OneOpen = createOneOpen();
  const friendsView: FriendsView = createFriendsView({
    slot: view.friendsSlot,
    open: (): void => social?.openFriends(),
  });
  party.onNote(note);
  return {
    handle(event: LiveEvent): void {
      if (event.type === 'thinking') {
        window.clearTimeout(thinkingTimer);
        if (mutes.has(event.name)) {
          show(think(state, null));
          return;
        }
        if (event.on) thinkingTimer = window.setTimeout((): void => show(think(state, null)), CHAT_THINKING.longestMs);
      }
      if (event.type === 'present') present = event.chat !== null;
      if (event.type === 'welcome' || (event.type === 'present' && present) || event.type === 'friends') refreshFriends();
      if (event.type === 'friends' && event.event !== undefined && social !== undefined) {
        const who: string = event.event.name;
        const reqKey: string = `friend-req:${who.toLowerCase()}`;
        switch (event.event.kind) {
          case 'requested':
            if (social.friendsOpen()) break;
            social.toasts.ask({
              key: reqKey,
              tone: 'friend',
              title: t('{name} wants to be friends', { name: who }),
              detail: t('Accept to see where they are and teleport together'),
              acceptLabel: t('Accept'),
              declineLabel: t('Decline'),
              onAccept: (): void => {
                void accept(who);
              },
              onDecline: (): void => {
                void remove(who);
              },
            });
            break;
          case 'accepted':
            social.toasts.dismiss(reqKey);
            social.toasts.note({ key: `friend-ok:${who.toLowerCase()}`, tone: 'friend', title: t('{name} accepted your friend request', { name: who }), detail: t('You can now teleport to each other from Friends') });
            break;
          case 'removed':
            social.toasts.dismiss(reqKey);
            break;
        }
      }
      if (event.type === 'gone' || event.type === 'away') present = false;
      const next: ChatState = receive(state, event);
      if (next !== state) show(next, bringsBacklog(event));
    },
    frame(playing: boolean, inHideout: boolean): void {
      const open: boolean = playing && (state.scope === 'everyone' || (inHideout && present));
      opened = open;
      view.show(open);
      if (playing && open && friends.available && !friends.loading && Date.now() - friendsRefreshedAt >= HIDEOUT_CHAT.friendsPollMs) {
        refreshFriends();
      }
      if (!open || shown) return;
      shown = true;
      if (store.read(HIDEOUT_CHAT.hintKey) !== null) return;
      store.write(HIDEOUT_CHAT.hintKey, '1');
      show(addNote(addNote(state, t(CHAT_WORDS.hint), 'hint'), t(CHAT_WORDS.wayfarer), 'hint'));
    },
    openDirect: message,
    linkItem(item: ItemInstance): boolean {
      if (!opened || item.ledger === null || social?.content === undefined) return false;
      const name: string = itemName(social.content, item);
      const token: string = `[${name}]`;
      const previous: string | null = pendingItem?.token ?? null;
      const ref: ChatItemRef = isUnidentified(item) ? { id: item.ledger, unidentified: true } : { id: item.ledger };
      pendingItem = { ref, token };
      view.insert(token, previous);
      return true;
    },
    friends: (): FriendsState => friends,
    onFriends(listener: (state: FriendsState) => void): void {
      friendListeners.push(listener);
    },
    befriend,
    accept,
    unfriend: remove,
    refreshFriends,
    mutesChanged(): void {
      if (state.thinking !== null && mutes.has(state.thinking)) show(think(state, null));
      server.live.mute(mutes.list());
      view.render(state);
    },
    notice: note,
    partiesSlot: view.partiesSlot,
    language: view.language,
    talkSlot: view.talkSlot,
    panels,
    draft: (text: string): void => view.draft(text),
    open: (): boolean => opened,
  };
}
