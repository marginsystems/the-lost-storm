import { t } from '../../sim/text/translate.ts';
import { el, setText } from './dom.ts';

export const SKILL_COUNTDOWN = {
  readyMinCooldown: 1.5,
  coolingEpsilon: 0.001,
} as const;

export interface SkillCountdown {
  update(remaining: number, cooldown: number): void;
}

export function countdownSeconds(remaining: number, cooldown: number): number {
  if (cooldown < SKILL_COUNTDOWN.readyMinCooldown || remaining <= SKILL_COUNTDOWN.coolingEpsilon) return 0;
  return Math.ceil(remaining);
}

export function createSkillCountdown(parent: HTMLElement): SkillCountdown {
  const label: HTMLSpanElement = el('span', 'skill-countdown', parent);
  const button: boolean = parent.getAttribute('role') === 'button';
  if (button) label.setAttribute('aria-hidden', 'true');
  else label.setAttribute('role', 'timer');
  let shown: number = 0;
  return {
    update(remaining: number, cooldown: number): void {
      const seconds: number = countdownSeconds(remaining, cooldown);
      if (shown === seconds) return;
      shown = seconds;
      if (seconds === 0) {
        label.classList.remove('tick');
        if (button) parent.removeAttribute('aria-description');
        else label.removeAttribute('aria-label');
        label.textContent = '';
        return;
      }
      const description: string = t('Cooldown: {seconds}s', { seconds });
      if (button) parent.setAttribute('aria-description', description);
      else label.setAttribute('aria-label', description);
      setText(label, String(seconds), true);
    },
  };
}
