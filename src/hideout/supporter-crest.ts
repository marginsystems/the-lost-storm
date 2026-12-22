import type { SupporterMark, SupporterTier } from '../../sim/content/supporter.ts';
import { sameMark } from '../../sim/content/supporter.ts';
import { key, t } from '../../sim/text/translate.ts';
import { createCrestIcon } from '../site/crest-icon.ts';

export const SUPPORTER_CREST = {
  className: 'supporter-crest',
  shownClass: 'shown',
  betaClass: 'supporter-beta',
  beta: 'β',
  size: 12,
} as const;

const CREST_NAMES: Readonly<Record<SupporterTier, string>> = {
  wayfarer: key('Wayfarer supporter'),
  stormkeeper: key('Stormkeeper supporter'),
  warden: key('Warden Patron'),
};

export function crestLabel(mark: SupporterMark): string {
  return mark.beta ? t('{crest}, beta supporter', { crest: t(CREST_NAMES[mark.tier]) }) : t(CREST_NAMES[mark.tier]);
}

export interface SupporterCrest {
  readonly element: HTMLElement;
  show(mark: SupporterMark | null): void;
}

export function createSupporterCrest(parent: HTMLElement, first: SupporterMark | null): SupporterCrest {
  const element: HTMLElement = document.createElement('i');
  element.className = SUPPORTER_CREST.className;
  element.setAttribute('role', 'img');
  parent.append(element);
  let shown: SupporterMark | null = null;
  const show = (mark: SupporterMark | null): void => {
    if (sameMark(shown, mark)) return;
    shown = mark;
    element.classList.toggle(SUPPORTER_CREST.shownClass, mark !== null);
    if (mark === null) {
      element.removeAttribute('aria-label');
      return;
    }
    element.dataset['tier'] = mark.tier;
    element.setAttribute('aria-label', crestLabel(mark));
    element.replaceChildren(createCrestIcon(mark.tier, SUPPORTER_CREST.size));
    if (!mark.beta) return;
    const beta: HTMLElement = document.createElement('small');
    beta.className = SUPPORTER_CREST.betaClass;
    beta.textContent = SUPPORTER_CREST.beta;
    element.append(beta);
  };
  show(first);
  return { element, show };
}
