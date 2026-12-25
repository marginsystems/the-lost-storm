import { CHAT_DOCK } from './chat-dock.ts';

export const CHAT_COVER = {
  chat: 'hideout-chat',
  chip: 'chat-chip',
  unfolded: 'unfolded',
  minimized: 'minimized',
} as const;

export interface ChatLook {
  readonly docked: boolean;
  readonly unfolded: boolean;
  readonly minimized: boolean;
}

export function onlyItsChip(look: ChatLook): boolean {
  return look.docked ? !look.unfolded : look.minimized;
}

export function chatCover(chat: Element): Element | null {
  const docked: boolean = chat.parentElement?.classList.contains(CHAT_DOCK.className) === true;
  const small: boolean = onlyItsChip({ docked, unfolded: chat.classList.contains(CHAT_COVER.unfolded), minimized: chat.classList.contains(CHAT_COVER.minimized) });
  return small ? chat.querySelector(`:scope > .${CHAT_COVER.chip}`) : chat;
}
