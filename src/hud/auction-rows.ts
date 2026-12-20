import { key } from '../../sim/text/translate.ts';
import { el } from './dom.ts';
import { iconSvg } from './icons.ts';

export const LOADING_TEXT: string = key('Looking…');

interface Leaving {
  readonly element: HTMLElement;
}

export function leave(row: Leaving): void {
  row.element.classList.remove('settled');
  row.element.classList.add('leaving');
  row.element.addEventListener('animationend', (event: AnimationEvent): void => {
    if (event.target === row.element && event.animationName === 'auction-row-out') row.element.remove();
  });
}

export function settleRow(row: HTMLElement): void {
  row.addEventListener('animationend', (event: AnimationEvent): void => {
    if (event.target === row && event.animationName === 'auction-row-in') row.classList.add('settled');
  });
}

export function coins(parent: HTMLElement, className: string): HTMLElement {
  const holder: HTMLDivElement = el('div', className, parent);
  el('span', 'gold-icon', holder).innerHTML = iconSvg('coin');
  return el('span', 'gold-text', holder);
}

export function shown(node: HTMLElement, visible: boolean): void {
  node.classList.toggle('shown', visible);
}
