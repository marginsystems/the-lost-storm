import type { Timers } from '../backend/backend.ts';
import type { LiveEvent } from '../backend/live.ts';
import { el, setText } from './dom.ts';
import { key, t } from '../../sim/text/translate.ts';

export const UPDATE_NOTICE = {
  buildChars: 7,
  reloadSyncWaitMs: 2000,
  shownClass: 'on',
  liveClass: 'live',
  reloadLabel: key('Reload'),
  laterLabel: key('Later'),
  dismissLabel: key('Dismiss'),
  liveFallback: key('A new update is live.'),
} as const;

const BUILD_HEX: RegExp = /^[0-9a-f]{7,40}$/;
const NOOP: () => void = (): void => undefined;

export type UpdateNoticeView =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'incoming'; readonly text: string }
  | { readonly kind: 'live'; readonly build: string; readonly text: string };

export interface UpdateNoticeState {
  readonly view: UpdateNoticeView;
  readonly dismissedLiveBuild: string | null;
}

export const INITIAL_UPDATE_NOTICE: UpdateNoticeState = {
  view: { kind: 'hidden' },
  dismissedLiveBuild: null,
};

export interface UpdateNoticeOptions {
  readonly parent: HTMLElement;
  readonly localBuild: string | undefined;
  readonly sync: () => Promise<void>;
  readonly reload: () => void;
  readonly timers: Timers;
  readonly track?: (element: HTMLElement) => void;
}

export interface UpdateNotice {
  readonly element: HTMLDivElement;
  handle(event: LiveEvent): void;
}

export function normalizeBuildId(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed: string = raw.trim().toLowerCase();
  return BUILD_HEX.test(trimmed) ? trimmed.slice(0, UPDATE_NOTICE.buildChars) : null;
}

export function isBuildOutdated(rawLocalBuild: string | undefined, remoteBuild: string): boolean {
  const local: string | null = normalizeBuildId(rawLocalBuild);
  const remote: string | null = normalizeBuildId(remoteBuild);
  return local !== null && remote !== null && local !== remote;
}

export function formatIncomingNotice(inSeconds: number, note: string | null): string {
  if (inSeconds <= 0) return note === null ? t('Update starting now.') : t('Update starting now: {note}', { note });
  if (inSeconds >= 60 && inSeconds % 60 === 0) {
    const minutes: number = inSeconds / 60;
    return note === null ? t('Update incoming in {minutes} min.', { minutes }) : t('Update incoming in {minutes} min: {note}', { minutes, note });
  }
  return note === null ? t('Update incoming in {seconds} s.', { seconds: inSeconds }) : t('Update incoming in {seconds} s: {note}', { seconds: inSeconds, note });
}

export function formatLiveNotice(note: string | null): string {
  return note === null ? t(UPDATE_NOTICE.liveFallback) : t('Update live: {note}', { note });
}

export function onUpdateNotice(state: UpdateNoticeState, inSeconds: number, note: string | null): UpdateNoticeState {
  if (state.view.kind === 'live') return state;
  return {
    view: { kind: 'incoming', text: formatIncomingNotice(inSeconds, note) },
    dismissedLiveBuild: state.dismissedLiveBuild,
  };
}

export function onRelease(state: UpdateNoticeState, rawLocalBuild: string | undefined, clientBuild: string, updateNote: string | null): UpdateNoticeState {
  const remote: string | null = normalizeBuildId(clientBuild);
  if (remote === null || !isBuildOutdated(rawLocalBuild, clientBuild)) {
    return state.view.kind === 'live' ? { view: { kind: 'hidden' }, dismissedLiveBuild: state.dismissedLiveBuild } : state;
  }
  if (state.dismissedLiveBuild === remote) return state;
  return {
    view: { kind: 'live', build: remote, text: formatLiveNotice(updateNote) },
    dismissedLiveBuild: state.dismissedLiveBuild,
  };
}

export function dismissUpdateNotice(state: UpdateNoticeState): UpdateNoticeState {
  if (state.view.kind === 'live') {
    return { view: { kind: 'hidden' }, dismissedLiveBuild: state.view.build };
  }
  return { view: { kind: 'hidden' }, dismissedLiveBuild: state.dismissedLiveBuild };
}

export async function saveAndReload(
  sync: () => Promise<void>,
  reload: () => void,
  timers: Timers,
  waitMs: number = UPDATE_NOTICE.reloadSyncWaitMs,
): Promise<void> {
  let cancel: () => void = NOOP;
  const timedOut: Promise<void> = new Promise<void>((resolve: () => void): void => {
    cancel = timers.after(waitMs, resolve);
  });
  const flushed: Promise<void> = (async (): Promise<void> => {
    try {
      await sync();
    } catch {
      return;
    }
  })();
  try {
    await Promise.race([flushed, timedOut]);
  } finally {
    cancel();
  }
  reload();
}

export function createUpdateNotice(options: UpdateNoticeOptions): UpdateNotice {
  let state: UpdateNoticeState = INITIAL_UPDATE_NOTICE;
  let reloading: boolean = false;

  const root: HTMLDivElement = el('div', 'update-notice', options.parent);
  root.setAttribute('role', 'status');
  options.track?.(root);

  const words: HTMLSpanElement = el('span', 'update-notice-text', root);
  const actions: HTMLDivElement = el('div', 'update-notice-actions', root);

  const reloadButton: HTMLButtonElement = el('button', 'update-notice-reload', actions);
  reloadButton.type = 'button';
  reloadButton.textContent = t(UPDATE_NOTICE.reloadLabel);
  reloadButton.tabIndex = -1;

  const dismissButton: HTMLButtonElement = el('button', 'update-notice-dismiss', actions);
  dismissButton.type = 'button';
  dismissButton.textContent = t(UPDATE_NOTICE.dismissLabel);
  dismissButton.tabIndex = -1;

  const render = (): void => {
    const wasShown: boolean = root.classList.contains(UPDATE_NOTICE.shownClass);
    const shown: boolean = state.view.kind !== 'hidden';
    const live: boolean = state.view.kind === 'live';
    if (state.view.kind !== 'hidden') setText(words, state.view.text, wasShown);
    root.classList.toggle(UPDATE_NOTICE.shownClass, shown);
    root.classList.toggle(UPDATE_NOTICE.liveClass, live);
    if (shown) setText(dismissButton, t(live ? UPDATE_NOTICE.laterLabel : UPDATE_NOTICE.dismissLabel), wasShown);
    reloadButton.tabIndex = live ? 0 : -1;
    dismissButton.tabIndex = shown ? 0 : -1;
  };

  reloadButton.addEventListener('click', (): void => {
    if (reloading) return;
    reloading = true;
    reloadButton.disabled = true;
    dismissButton.disabled = true;
    void saveAndReload(options.sync, options.reload, options.timers);
  });

  dismissButton.addEventListener('click', (): void => {
    if (reloading) return;
    state = dismissUpdateNotice(state);
    render();
  });

  return {
    element: root,
    handle(event: LiveEvent): void {
      if (event.type === 'update_notice') {
        state = onUpdateNotice(state, event.inSeconds, event.note);
        render();
      } else if (event.type === 'release') {
        state = onRelease(state, options.localBuild, event.clientBuild, event.updateNote);
        render();
      }
    },
  };
}
