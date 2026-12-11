import { el, label } from './dom.ts';
import { key, t } from '../../sim/text/translate.ts';

export const STALL_NOTICE = {
  text: key('The world stopped moving.'),
  action: key('Resume'),
  shownClass: 'on',
} as const;

export interface StallNotice {
  show(): void;
  hide(): void;
}

export function createStallNotice(parent: HTMLElement, resume: () => void): StallNotice {
  const note: HTMLDivElement = el('div', 'stall-notice', parent);
  note.setAttribute('role', 'status');
  label('stall-text', t(STALL_NOTICE.text), note);
  const button: HTMLButtonElement = el('button', 'stall-resume', note);
  button.type = 'button';
  button.textContent = t(STALL_NOTICE.action);
  button.tabIndex = -1;
  button.addEventListener('click', resume);
  const set = (on: boolean): void => {
    note.classList.toggle(STALL_NOTICE.shownClass, on);
    button.tabIndex = on ? 0 : -1;
  };
  return {
    show: (): void => set(true),
    hide: (): void => set(false),
  };
}
