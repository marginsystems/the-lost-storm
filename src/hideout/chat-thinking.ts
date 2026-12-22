import { t } from '../../sim/text/translate.ts';
import { CHAT_WORDS } from './chat.ts';
import { make } from './chat-rows.ts';

export const CHAT_THINKING = { dots: 3, longestMs: 60_000 } as const;

export interface ThinkingLine {
  show(on: boolean): void;
}

export function createThinkingLine(parent: HTMLElement): ThinkingLine {
  const row: HTMLDivElement = make('div', 'chat-thinking', parent);
  row.setAttribute('role', 'status');
  const inner: HTMLDivElement = make('div', 'chat-thinking-inner', row);
  const words: HTMLSpanElement = make('span', 'chat-thinking-words', inner);
  const dots: HTMLSpanElement = make('span', 'chat-thinking-dots', inner);
  dots.setAttribute('aria-hidden', 'true');
  for (let index: number = 0; index < CHAT_THINKING.dots; index += 1) make('span', 'chat-thinking-dot', dots);
  return {
    show(on: boolean): void {
      row.classList.toggle('shown', on);
      if (on && words.textContent === '') words.textContent = t(CHAT_WORDS.thinking);
    },
  };
}
