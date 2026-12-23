import { el, label } from './dom.ts';
import { TREE_NODES } from './tree-nodes.ts';
import { t } from '../../sim/text/translate.ts';

export interface TreeHead {
  readonly head: HTMLDivElement;
  readonly points: HTMLDivElement;
  readonly pointCount: HTMLSpanElement;
  readonly pointWord: HTMLSpanElement;
  readonly search: HTMLInputElement;
  readonly zoomOut: HTMLButtonElement;
  readonly zoomIn: HTMLButtonElement;
  readonly recentre: HTMLButtonElement;
  readonly restart: HTMLButtonElement;
}

export function createTreeHead(element: HTMLDivElement, title: string, close: () => void): TreeHead {
  element.style.setProperty('--socket', `${TREE_NODES.minor}px`);
  element.style.setProperty('--notable', `${TREE_NODES.notable}px`);
  element.style.setProperty('--keystone', `${TREE_NODES.keystone}px`);
  element.style.setProperty('--ability', `${TREE_NODES.ability}px`);
  element.style.setProperty('--ability-rim', `${TREE_NODES.abilityRim}px`);
  element.style.setProperty('--variant-rim', `${TREE_NODES.variantRim}px`);
  const head: HTMLDivElement = el('div', 'tree-head', element);
  label('tree-title', title, head);
  const points: HTMLDivElement = el('div', 'tree-points', head);
  const pointCount: HTMLSpanElement = el('span', 'tree-points-count', points);
  const pointWord: HTMLSpanElement = el('span', 'tree-points-word', points);
  const search: HTMLInputElement = el('input', 'chart-search', head);
  search.type = 'text';
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.enterKeyHint = 'search';
  search.setAttribute('role', 'searchbox');
  search.placeholder = t('Find a place');
  search.setAttribute('aria-label', t('Find a place on the skill tree'));
  const zoomOut: HTMLButtonElement = el('button', 'chart-zoom chart-step', head);
  zoomOut.type = 'button';
  zoomOut.textContent = '−';
  zoomOut.setAttribute('aria-label', t('Zoom out'));
  const zoomIn: HTMLButtonElement = el('button', 'chart-zoom chart-step', head);
  zoomIn.type = 'button';
  zoomIn.textContent = '+';
  zoomIn.setAttribute('aria-label', t('Zoom in'));
  const recentre: HTMLButtonElement = el('button', 'chart-zoom chart-centre', head);
  recentre.type = 'button';
  recentre.textContent = t('Centre');
  recentre.setAttribute('aria-label', t('Centre the skill tree on where you are'));
  const restart: HTMLButtonElement = el('button', 'chart-restart', head);
  restart.type = 'button';
  const shut: HTMLButtonElement = el('button', 'chart-close', head);
  shut.type = 'button';
  shut.textContent = '×';
  shut.setAttribute('aria-label', t('Close the skill tree'));
  shut.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    close();
  });
  return { head, points, pointCount, pointWord, search, zoomOut, zoomIn, recentre, restart };
}
