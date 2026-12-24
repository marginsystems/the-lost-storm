import { t, tn } from '../../sim/text/translate.ts';
import { el, label, setClass, setText } from './dom.ts';
import type { FinderTold } from './tree-finder.ts';

export interface FinderViewHooks {
  readonly step: (by: 1 | -1) => void;
  readonly clear: () => void;
  readonly over: () => void;
}

export interface FinderView {
  tell(told: FinderTold | null, from: string): void;
}

export function finderCount(told: FinderTold): string {
  if (told.count === 0) return t('No place found');
  if (told.index !== null && told.count > 1) return t('{index} of {count}', { index: told.index + 1, count: told.count });
  return told.source === 'search' ? tn('{count} place found', '{count} places found', told.count) : tn('{count} place', '{count} places', told.count);
}

function button(className: string, text: string, name: string, act: () => void, parent: HTMLElement): HTMLButtonElement {
  const made: HTMLButtonElement = el('button', className, parent);
  made.type = 'button';
  made.textContent = text;
  made.setAttribute('aria-label', name);
  made.addEventListener('click', act);
  return made;
}

export function createFinderView(viewport: HTMLElement, hooks: FinderViewHooks): FinderView {
  const bar: HTMLDivElement = el('div', 'tree-finder', viewport);
  for (const type of ['pointerdown', 'pointermove', 'click']) bar.addEventListener(type, (event: Event): void => event.stopPropagation());
  bar.addEventListener('pointerenter', hooks.over);
  const title: HTMLDivElement = label('tree-finder-title', '', bar);
  const count: HTMLDivElement = label('tree-finder-count', '', bar);
  count.setAttribute('role', 'status');
  const steps: readonly HTMLButtonElement[] = [
    button('tree-finder-button tree-finder-step', '\u2039', t('Previous place'), (): void => hooks.step(-1), bar),
    button('tree-finder-button tree-finder-step', '\u203a', t('Next place'), (): void => hooks.step(1), bar),
  ];
  button('tree-finder-button tree-finder-clear', t('Clear'), t('Clear the marked places'), hooks.clear, bar);
  return {
    tell(told: FinderTold | null, from: string): void {
      const was: boolean = bar.classList.contains('shown');
      setClass(bar, 'shown', told !== null);
      if (told === null) return;
      const name: string = told.source === 'advice' ? from : '';
      setText(title, name, was);
      setClass(title, 'named', name !== '');
      setText(count, finderCount(told), was);
      for (const step of steps) setClass(step, 'idle', told.count === 0);
    },
  };
}
