import { key, t } from '../../sim/text/translate.ts';
import { el, label } from '../hud/dom.ts';
import type { SocialFlow, SocialState } from './social-flow.ts';

export const APPEAR_OFFLINE = {
  text: key('Appear offline'),
  failed: key('That could not be saved. Try again in a moment.'),
} as const;

export interface AppearOfflineSwitch {
  readonly row: HTMLDivElement;
}

export function mountAppearOffline(parent: HTMLElement, flow: Pick<SocialFlow, 'subscribe' | 'state' | 'setAppearOffline'>): AppearOfflineSwitch {
  const row: HTMLDivElement = el('div', 'appear-offline', parent);
  label('set-name appear-offline-label', t(APPEAR_OFFLINE.text), row);
  const toggle: HTMLButtonElement = el('button', 'set-switch', row);
  toggle.type = 'button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-label', t(APPEAR_OFFLINE.text));
  el('span', 'set-switch-knob', toggle);
  toggle.addEventListener('click', (): void => flow.setAppearOffline(flow.state().appearOffline !== true));
  const trouble: HTMLDivElement = el('div', 'appear-offline-trouble', parent);
  label('set-detail appear-offline-trouble-text', t(APPEAR_OFFLINE.failed), trouble).setAttribute('role', 'status');
  flow.subscribe((state: SocialState): void => {
    toggle.disabled = state.appearOffline === null;
    toggle.setAttribute('aria-checked', String(state.appearOffline === true));
    trouble.classList.toggle('shown', state.privacyFailed);
  });
  return { row };
}
