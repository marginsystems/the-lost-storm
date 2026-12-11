import type { LiveEvent } from '../backend/live.ts';
import { key, t } from '../../sim/text/translate.ts';
import type { ChatEntry } from './chat.ts';

export const CHAT_FOLD = {
  empty: key('Chat'),
  most: 9,
} as const;

export interface FoldState {
  readonly unfolded: boolean;
  readonly unread: number;
}

export type FoldEvent = { readonly kind: 'unfold' } | { readonly kind: 'fold' } | { readonly kind: 'heard'; readonly lines: number };

export const FOLDED: FoldState = { unfolded: false, unread: 0 };

export function foldStep(state: FoldState, event: FoldEvent): FoldState {
  switch (event.kind) {
    case 'unfold':
      return state.unfolded && state.unread === 0 ? state : { unfolded: true, unread: 0 };
    case 'fold':
      return state.unfolded ? { unfolded: false, unread: 0 } : state;
    case 'heard':
      return state.unfolded || event.lines <= 0 ? state : { unfolded: false, unread: state.unread + event.lines };
  }
  return state;
}

export function heard(entry: ChatEntry, muted: (name: string) => boolean): boolean {
  switch (entry.kind) {
    case 'line':
    case 'party':
      return !entry.own && !muted(entry.line.name);
    case 'whisper':
      return entry.dir === 'from' && !muted(entry.with);
    case 'note':
      return false;
  }
  return false;
}

export interface Arrival {
  readonly backlog: boolean;
  readonly docked: boolean;
}

export function freshLines(added: readonly ChatEntry[], arrival: Arrival, muted: (name: string) => boolean): number {
  if (arrival.backlog || !arrival.docked) return 0;
  return added.filter((entry: ChatEntry): boolean => heard(entry, muted)).length;
}

export function bringsBacklog(event: LiveEvent): boolean {
  if (event.type === 'welcome') return true;
  return event.type === 'present' && event.chat !== null;
}

export function unreadLabel(unread: number): string {
  if (unread <= 0) return '';
  return unread > CHAT_FOLD.most ? `${String(CHAT_FOLD.most)}+` : String(unread);
}

export function chipText(entries: readonly ChatEntry[], muted: (name: string) => boolean): string {
  for (let index: number = entries.length - 1; index >= 0; index -= 1) {
    const entry: ChatEntry | undefined = entries[index];
    if (entry === undefined) continue;
    switch (entry.kind) {
      case 'line':
        if (entry.own || !muted(entry.line.name)) return t('{name}: {text}', { name: entry.line.name, text: entry.line.text });
        break;
      case 'party':
        if (entry.own || !muted(entry.line.name)) return t('Party · {name}: {text}', { name: entry.line.name, text: entry.line.text });
        break;
      case 'whisper':
        if (entry.dir === 'to' || !muted(entry.with)) return entry.dir === 'from' ? t('From {name}: {text}', { name: entry.with, text: entry.line.text }) : t('To {name}: {text}', { name: entry.with, text: entry.line.text });
        break;
      case 'note':
        break;
    }
  }
  return t(CHAT_FOLD.empty);
}
