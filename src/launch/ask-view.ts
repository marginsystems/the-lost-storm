import { el, label } from '../hud/dom.ts';
import { thumbIcon } from './feedback-card.ts';
import type { Rating } from './alpha.ts';
import { ASK_PROMPT } from './ask-prompt.ts';
import askCss from './ask.css?inline';
import { t } from '../../sim/text/translate.ts';

export const ASK_VIEW = {
  styleId: 'ask-styles',
  on: 'on',
  off: 'off',
} as const;

export interface AskHooks {
  rate(rating: Rating): void;
  later(): void;
}

export interface AskView {
  setShown(shown: boolean): void;
}

function ensureStyles(): void {
  if (document.getElementById(ASK_VIEW.styleId) !== null) return;
  const style: HTMLStyleElement = el('style', '', document.head);
  style.id = ASK_VIEW.styleId;
  style.textContent = askCss;
}

function thumb(parent: HTMLElement, rating: Rating, hooks: AskHooks): HTMLButtonElement {
  const button: HTMLButtonElement = el('button', `ask-thumb ask-${rating}`, parent);
  button.type = 'button';
  button.appendChild(thumbIcon());
  button.addEventListener('click', (): void => hooks.rate(rating));
  return button;
}

export function createAskView(hud: HTMLElement, hooks: AskHooks): AskView {
  ensureStyles();
  const root: HTMLDivElement = el('div', 'ask-line', hud);
  root.setAttribute('role', 'status');
  root.dataset['shown'] = ASK_VIEW.off;
  root.inert = true;
  const text: HTMLDivElement = label('ask-text', '', root);
  const row: HTMLDivElement = el('div', 'ask-row', root);
  const up: HTMLButtonElement = thumb(row, 'up', hooks);
  const down: HTMLButtonElement = thumb(row, 'down', hooks);
  const later: HTMLButtonElement = el('button', 'ask-later', row);
  later.type = 'button';
  later.addEventListener('click', (): void => hooks.later());
  const writeWords = (): void => {
    text.textContent = t(ASK_PROMPT.line);
    up.setAttribute('aria-label', t('Thumbs up'));
    down.setAttribute('aria-label', t('Thumbs down'));
    later.textContent = t(ASK_PROMPT.later);
  };
  return {
    setShown(shown: boolean): void {
      const next: string = shown ? ASK_VIEW.on : ASK_VIEW.off;
      if (root.dataset['shown'] === next) return;
      if (shown) writeWords();
      root.dataset['shown'] = next;
      root.inert = !shown;
    },
  };
}
