import type { FriendsState } from './friends.ts';
import { friendsSummary } from './friends.ts';
import { key, t } from '../../sim/text/translate.ts';

export const FRIENDS_VIEW = { title: key('Friends'), leaveMs: 600 } as const;

export interface FriendsViewOptions {
  readonly slot: HTMLElement;
  open(): void;
}

export interface FriendsView {
  render(state: FriendsState): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const made: HTMLElementTagNameMap[K] = document.createElement(tag);
  made.className = className;
  parent.append(made);
  return made;
}

function fadeOut(element: HTMLElement, className: string): void {
  element.classList.add(className);
  window.setTimeout((): void => element.remove(), FRIENDS_VIEW.leaveMs);
}

export function createFriendsView(options: FriendsViewOptions): FriendsView {
  const box: HTMLDivElement = make('div', 'friends', options.slot);
  const inner: HTMLDivElement = make('div', 'friends-inner', box);
  const header: HTMLButtonElement = make('button', 'friends-header', inner);
  header.type = 'button';
  make('span', 'friends-title', header).textContent = t(FRIENDS_VIEW.title);
  const badge: HTMLSpanElement = make('span', 'friends-badge', header);
  const summary: HTMLSpanElement = make('span', 'friends-summary', header);
  let said: string = '';
  header.addEventListener('click', (): void => options.open());

  const tell = (text: string): void => {
    if (text === said) return;
    said = text;
    for (const old of summary.querySelectorAll('.friends-count:not(.leaving)')) if (old instanceof HTMLElement) fadeOut(old, 'leaving');
    if (text !== '') make('span', 'friends-count', summary).textContent = text;
  };

  return {
    render(state: FriendsState): void {
      box.classList.toggle('shown', state.available && state.list !== null);
      const incomingCount: number = state.list?.incoming.length ?? 0;
      badge.textContent = incomingCount > 9 ? '9+' : String(incomingCount);
      badge.classList.toggle('shown', incomingCount > 0);
      header.classList.toggle('has-incoming', incomingCount > 0);
      tell(friendsSummary(state.list));
    },
  };
}
