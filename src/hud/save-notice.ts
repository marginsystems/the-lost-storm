import type { Backend, BackendState } from '../backend/backend.ts';
import { el, setText } from './dom.ts';
import { key, t } from '../../sim/text/translate.ts';

export const SAVE_NOTICE = {
  stopped: key('Saving stopped on this page. Reload to carry on from your last save.'),
  signedOut: key('This device was signed out of your account. Reload and sign in again to keep playing.'),
  action: key('Reload'),
  shownClass: 'on',
} as const;

export interface SaveNotice {
  readonly shown: boolean;
  follow(state: BackendState): void;
}

const NOTICE_TEXT: Readonly<Record<BackendState, string | null>> = {
  offline: null,
  cloud: null,
  stopped: SAVE_NOTICE.stopped,
  'signed-out': SAVE_NOTICE.signedOut,
};

export function createSaveNotice(parent: HTMLElement, reload: () => void): SaveNotice {
  let shown: boolean = false;
  const note: HTMLDivElement = el('div', 'save-notice', parent);
  note.setAttribute('role', 'status');
  const words: HTMLSpanElement = el('span', 'save-notice-text', note);
  const button: HTMLButtonElement = el('button', 'save-notice-reload', note);
  button.type = 'button';
  button.textContent = t(SAVE_NOTICE.action);
  button.tabIndex = -1;
  button.addEventListener('click', (): void => {
    button.disabled = true;
    reload();
  });
  return {
    get shown(): boolean {
      return shown;
    },
    follow(state: BackendState): void {
      const text: string | null = NOTICE_TEXT[state];
      if (text !== null) setText(words, t(text), shown);
      shown = text !== null;
      note.classList.toggle(SAVE_NOTICE.shownClass, shown);
      button.tabIndex = shown ? 0 : -1;
    },
  };
}

export function watchSaveNotice(parent: HTMLElement, backend: Pick<Backend, 'state' | 'subscribe'>, reload: () => void): SaveNotice {
  const notice: SaveNotice = createSaveNotice(parent, reload);
  notice.follow(backend.state());
  backend.subscribe((state: BackendState): void => notice.follow(state));
  return notice;
}
