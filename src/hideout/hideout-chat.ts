import type { FriendResult, FriendsResult, NameRefusal, NameResult } from '../backend/api.ts';
import type { HideoutServer } from '../backend/browser.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import { sayable } from '../backend/live-protocol.ts';
import { nameProblem, NAME_MESSAGES, tidyName } from '../lobby/lobby-model.ts';
import { createBrowserStore } from '../storage.ts';
import type { PartyFlow } from '../party/party-flow.ts';
import { inviteWayfarer } from './wayfarer-trip.ts';
import type { WayfarerInvite } from './wayfarer-trip.ts';
import type { ChatAction, ChatState, ChatStep } from './chat.ts';
import { bringsBacklog } from './chat-fold.ts';
import { addNote, CHAT_WORDS, command, EMPTY_CHAT, friendText, GENERAL, PARTY, receive, renameText, target } from './chat.ts';
import { parseChat } from './chat-command.ts';
import type { ChatView, Submitted } from './chat-view.ts';
import { createChatView } from './chat-view.ts';
import type { FriendsState, FriendsStep } from './friends.ts';
import { friendsFetched, NO_FRIENDS, wantFriends } from './friends.ts';
import type { FriendsView } from './friends-view.ts';
import { createFriendsView } from './friends-view.ts';
import type { OneOpen } from '../hud/one-open.ts';
import { createOneOpen } from '../hud/one-open.ts';
import type { Mutes } from './mute.ts';
import { key, t } from '../../sim/text/translate.ts';

export const HIDEOUT_CHAT = { requestMs: 6000, hintKey: 'the-lost-storm.chat-hint.v1', unsentText: key('Not connected. Try again in a moment.'), longText: key('That is too long to send.'), noParties: key('Parties are not available here.') } as const;

export interface HideoutChat {
  handle(event: LiveEvent): void;
  frame(playing: boolean, inHideout: boolean): void;
  openDirect(name: string): void;
  friends(): FriendsState;
  onFriends(listener: (state: FriendsState) => void): void;
  befriend(name: string): Promise<FriendResult>;
  accept(name: string): Promise<FriendResult>;
  refreshFriends(): void;
  mutesChanged(): void;
  notice(text: string): void;
  readonly partiesSlot: HTMLElement;
  readonly talkSlot: HTMLElement;
  readonly panels: OneOpen;
  draft(text: string): void;
  open(): boolean;
}

function signal(): AbortSignal {
  return AbortSignal.timeout(HIDEOUT_CHAT.requestMs);
}

export type PickName = (name: string, line: ChatLine | null, anchor: HTMLElement) => void;

export type ChatParty = Pick<PartyFlow, 'available' | 'say' | 'invite' | 'kick' | 'lead' | 'leave' | 'onNote'>;

type Sendable = Exclude<ChatAction, { readonly kind: 'none' | 'wayfarer_invite' }>;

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

export function startHideoutChat(server: HideoutServer, root: HTMLElement, canFocus: () => boolean, mutes: Mutes, pick: PickName, party: ChatParty): HideoutChat {
  let state: ChatState = EMPTY_CHAT;
  let present: boolean = false;
  let shown: boolean = false;
  let opened: boolean = false;
  let friends: FriendsState = NO_FRIENDS;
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
  const dispatch = (action: Sendable): boolean => {
    switch (action.kind) {
      case 'say':
        return server.live.say(action.text);
      case 'whisper':
        return server.live.whisper(action.to, action.text);
      case 'party_say':
        return party.say(action.text);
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
    const step: ChatStep = command(state, parseChat(raw, state.names));
    show(step.state);
    if (step.action.kind === 'none') return { clear: true, keepOpen: step.keepOpen };
    if (step.action.kind === 'wayfarer_invite') {
      const result: WayfarerInvite = inviteWayfarer(server.live);
      if (result === 'unavailable') note(t('The Wayfarer is unavailable for travel on this server.'));
      if (result === 'unsent') note(t(HIDEOUT_CHAT.unsentText));
      return { clear: result !== 'unsent', keepOpen: result === 'unsent' };
    }
    const words: string | null = textOf(step.action);
    if (words !== null && sayable(words) === null) {
      note(t(HIDEOUT_CHAT.longText));
      return { clear: false, keepOpen: true };
    }
    if (dispatch(step.action)) return { clear: true, keepOpen: false };
    if (step.action.kind.startsWith('party_') && !party.available()) {
      note(t(HIDEOUT_CHAT.noParties));
      return { clear: true, keepOpen: false };
    }
    note(t(HIDEOUT_CHAT.unsentText));
    return { clear: false, keepOpen: true };
  };
  const showFriends = (next: FriendsState): void => {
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
    const step: FriendsStep = wantFriends(friends);
    showFriends(step.state);
    if (step.fetch) void fetchFriends();
  };
  const settleFriend = (result: FriendResult, name: string): void => {
    if (result.kind === 'unsupported') showFriends(friendsFetched(friends, { kind: 'unsupported' }).state);
    else refreshFriends();
    if (result.kind !== 'ok' || result.state !== 'none') note(friendText(result, name));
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
    submit,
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
    panels,
    message,
    accept: (name: string): void => {
      void accept(name);
    },
    remove: (name: string): void => void remove(name),
  });
  party.onNote(note);
  return {
    handle(event: LiveEvent): void {
      if (event.type === 'present') present = event.chat !== null;
      if (event.type === 'welcome' || (event.type === 'present' && present) || event.type === 'friends') refreshFriends();
      if (event.type === 'gone' || event.type === 'away') present = false;
      const next: ChatState = receive(state, event);
      if (next !== state) show(next, bringsBacklog(event));
    },
    frame(playing: boolean, inHideout: boolean): void {
      const open: boolean = playing && (state.scope === 'everyone' || (inHideout && present));
      opened = open;
      view.show(open);
      if (!open || shown) return;
      shown = true;
      if (store.read(HIDEOUT_CHAT.hintKey) !== null) return;
      store.write(HIDEOUT_CHAT.hintKey, '1');
      show(addNote(state, t(CHAT_WORDS.hint), 'hint'));
    },
    openDirect: message,
    friends: (): FriendsState => friends,
    onFriends(listener: (state: FriendsState) => void): void {
      friendListeners.push(listener);
    },
    befriend,
    accept,
    refreshFriends,
    mutesChanged(): void {
      server.live.mute(mutes.list());
      view.render(state);
    },
    notice: note,
    partiesSlot: view.partiesSlot,
    talkSlot: view.talkSlot,
    panels,
    draft: (text: string): void => view.draft(text),
    open: (): boolean => opened,
  };
}
