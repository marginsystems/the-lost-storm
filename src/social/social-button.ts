import { t } from '../../sim/text/translate.ts';
import { el, setText } from '../hud/dom.ts';
import { SOCIAL } from './social-model.ts';

const PEOPLE: string =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8.5" r="3.2"/><path d="M3.2 19c.4-3.4 2.7-5.4 5.8-5.4s5.4 2 5.8 5.4"/><path d="M15.4 5.6a3.2 3.2 0 0 1 0 5.8M17.6 14.2c1.8.8 2.9 2.4 3.2 4.8"/></svg>';

export interface SocialButton {
  readonly element: HTMLButtonElement;
  setOpen(open: boolean): void;
  setCount(count: number | null): void;
  setAsking(count: number): void;
}

export function createSocialButton(parent: HTMLElement, onClick: () => void): SocialButton {
  const element: HTMLButtonElement = el('button', 'hud-menu-btn hud-social-btn', parent);
  element.type = 'button';
  element.setAttribute('aria-label', t(SOCIAL.title));
  const icon: HTMLSpanElement = el('span', 'social-btn-icon', element);
  icon.innerHTML = PEOPLE;
  const count: HTMLSpanElement = el('span', 'social-btn-count', element);
  const badge: HTMLSpanElement = el('span', 'menu-badge', element);
  const badgeText: HTMLSpanElement = el('span', 'badge-pulse', badge);
  element.addEventListener('click', onClick);
  return {
    element,
    setOpen: (open: boolean): void => void element.classList.toggle('open', open),
    setCount(next: number | null): void {
      element.classList.toggle('counted', next !== null);
      if (next !== null) setText(count, String(next), true);
    },
    setAsking(next: number): void {
      if (next > 0) setText(badgeText, String(next), true);
      badge.classList.toggle('visible', next > 0);
    },
  };
}
