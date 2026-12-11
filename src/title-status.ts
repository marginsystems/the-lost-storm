import type { Timers } from './backend/backend.ts';
import { key, t } from '../sim/text/translate.ts';

export const STATUS_LINE = {
  textClass: 'title-line',
  leavingClass: 'leaving',
  failedClass: 'failed',
  leaveAnimation: 'line-out',
  dwellMs: 320,
  settleMs: 700,
} as const;

export const TITLE_NOTICES = {
  freshStart: key('A new storm has begun.'),
  setAside: key('Your earlier save could not be read and was set aside. A new journey starts here.'),
} as const;

export type TitleNotice = keyof typeof TITLE_NOTICES;

export function titleNotice(notice: TitleNotice): string {
  return t(TITLE_NOTICES[notice]);
}

export function enterLabel(known: boolean): string {
  return known ? t('Continue') : t('Enter');
}

export function reloadLabel(): string {
  return t('Reload');
}

export function unbuiltZoneLine(zone: string, error: unknown): string {
  return error instanceof Error ? t('{zone} could not be built: {reason}', { zone, reason: error.message }) : t('{zone} could not be built.', { zone });
}

export interface LineEnd {
  readonly animationName: string;
}

export interface LineNode {
  textContent: string | null;
  className: string;
  readonly classList: { add(token: string): void };
  setAttribute(name: string, value: string): void;
  addEventListener(type: 'animationend', listener: (event: LineEnd) => void): void;
  remove(): void;
  readonly isConnected: boolean;
}

export interface LineRoot<N extends LineNode> {
  readonly textContent: string | null;
  readonly classList: { contains(token: string): boolean };
  append(node: N): void;
  replaceChildren(): void;
}

export interface StatusLine {
  show(text: string): void;
  freeze(): void;
  current(): string;
}

export function createStatusLine<N extends LineNode>(root: LineRoot<N>, make: () => N, timers: Timers): StatusLine {
  let wanted: string = root.textContent?.trim() ?? '';
  let shown: string = wanted;
  let line: N | null = null;
  let holding: boolean = false;
  let frozen: boolean = false;

  const leave = (node: N): void => {
    let gone: boolean = false;
    const drop = (): void => {
      if (gone) return;
      gone = true;
      node.remove();
    };
    node.classList.add(STATUS_LINE.leavingClass);
    node.setAttribute('aria-hidden', 'true');
    node.addEventListener('animationend', (event: LineEnd): void => {
      if (event.animationName === STATUS_LINE.leaveAnimation) drop();
    });
    timers.after(STATUS_LINE.settleMs, drop);
  };

  const add = (text: string): N => {
    const node: N = make();
    node.className = STATUS_LINE.textClass;
    node.textContent = text;
    root.append(node);
    return node;
  };

  const apply = (): void => {
    frozen = frozen || root.classList.contains(STATUS_LINE.failedClass) || (line !== null && !line.isConnected);
    if (frozen || (wanted === shown && line !== null)) return;
    if (line !== null) leave(line);
    else root.replaceChildren();
    shown = wanted;
    line = shown === '' ? null : add(shown);
    if (line === null) return;
    holding = true;
    timers.after(STATUS_LINE.dwellMs, (): void => {
      holding = false;
      apply();
    });
  };

  if (shown !== '') {
    root.replaceChildren();
    line = add(shown);
  }

  return {
    show(text: string): void {
      wanted = text;
      if (!holding) apply();
    },
    freeze(): void {
      frozen = true;
    },
    current: (): string => wanted,
  };
}
