import type { VoicesSetting } from '../hideout/voices-setting.ts';
import { el, label } from './dom.ts';
import { key, t } from '../../sim/text/translate.ts';

export const VOICES_SWITCH = {
  text: key('Players’ voices'),
} as const;

export function mountVoicesSwitch(parent: HTMLElement, setting: VoicesSetting): void {
  const row: HTMLDivElement = el('div', 'volume-head', parent);
  label('volume-mute-label', t(VOICES_SWITCH.text), row);
  const toggle: HTMLButtonElement = el('button', 'set-switch', row);
  toggle.type = 'button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-label', t(VOICES_SWITCH.text));
  el('span', 'set-switch-knob', toggle);
  const render = (): void => {
    toggle.setAttribute('aria-checked', String(setting.on()));
  };
  toggle.addEventListener('click', (): void => {
    setting.set(!setting.on());
    render();
  });
  render();
}
