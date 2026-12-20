import type { KeyValueStore } from '../backend/backend.ts';
import { el } from '../hud/dom.ts';
import { LATEST_UPDATE } from '../changelog/entry.ts';
import type { ChangelogEntry } from '../changelog/entry.ts';
import type { NoticeItem } from './whats-new.ts';
import { markSeen, noticeItems, readLatestUpdate, settleWhatsNew, tagLabel, updatedHeading, WHATS_NEW } from './whats-new.ts';
import { t } from '../../sim/text/translate.ts';

export interface WhatsNewPage {
  readonly title: HTMLElement;
  readonly store: KeyValueStore;
}

export interface WhatsNewView {
  close(): void;
}

const SVG = 'http://www.w3.org/2000/svg' as const;
const CROSS: { readonly viewBox: string; readonly size: string; readonly path: string; readonly stroke: string } = { viewBox: '0 0 12 12', size: '12', path: 'M2 2l8 8M10 2l-8 8', stroke: '1.5' };
const HEADING_ID: string = 'whats-new-heading';
const ENTER: string = '#title-enter';

function crossIcon(parent: HTMLElement): void {
  const svg: SVGSVGElement = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', CROSS.viewBox);
  svg.setAttribute('width', CROSS.size);
  svg.setAttribute('height', CROSS.size);
  svg.setAttribute('aria-hidden', 'true');
  const path: SVGPathElement = document.createElementNS(SVG, 'path');
  path.setAttribute('d', CROSS.path);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', CROSS.stroke);
  path.setAttribute('stroke-linecap', 'round');
  svg.append(path);
  parent.append(svg);
}

function noticeLine(list: HTMLUListElement, item: NoticeItem): void {
  const line: HTMLLIElement = el('li', item.title === null ? '' : 'whats-new-pick', list);
  if (item.title !== null) el('strong', 'whats-new-pick-title', line).textContent = item.title;
  el('span', 'whats-new-pick-text', line).textContent = item.text;
}

export function mountWhatsNewView(title: HTMLElement, entry: ChangelogEntry, onClose: () => void): WhatsNewView {
  const root: HTMLElement = el('aside', 'whats-new', null);
  root.setAttribute('aria-labelledby', HEADING_ID);
  const fold: HTMLDivElement = el('div', 'whats-new-fold', root);
  const panel: HTMLDivElement = el('div', 'whats-new-panel', fold);
  const head: HTMLDivElement = el('div', 'whats-new-head', panel);
  const heading: HTMLParagraphElement = el('p', 'whats-new-kicker', head);
  heading.id = HEADING_ID;
  heading.textContent = updatedHeading(entry);
  const close: HTMLButtonElement = el('button', 'whats-new-close', head);
  close.type = 'button';
  close.setAttribute('aria-label', t('Close'));
  crossIcon(close);
  el('h2', 'whats-new-title', panel).textContent = entry.title;
  if (entry.summary !== null) el('p', 'whats-new-summary', panel).textContent = entry.summary;
  const list: HTMLUListElement = el('ul', 'whats-new-lines', panel);
  for (const item of noticeItems(entry)) noticeLine(list, item);
  const all: HTMLAnchorElement = el('a', 'whats-new-all', panel);
  all.href = WHATS_NEW.changelogPath;
  all.target = '_blank';
  all.rel = 'noopener';
  all.textContent = t('All patch notes');
  title.append(root);
  requestAnimationFrame((): void => {
    requestAnimationFrame((): void => {
      if (!root.inert) root.classList.add(WHATS_NEW.shownClass);
    });
  });
  const view: WhatsNewView = {
    close(): void {
      if (root.inert) return;
      root.inert = true;
      root.classList.remove(WHATS_NEW.shownClass);
    },
  };
  close.addEventListener('click', (): void => {
    view.close();
    onClose();
  });
  return view;
}

function translateVersionTag(): void {
  for (const tag of document.querySelectorAll<HTMLElement>(LATEST_UPDATE.tagSelector)) {
    const label: string | null = tagLabel(tag.dataset['stage'], tag.dataset['version']);
    if (label !== null) tag.textContent = label;
  }
}

export function startWhatsNew(page: WhatsNewPage): void {
  translateVersionTag();
  const latest: ChangelogEntry | null = readLatestUpdate(document.getElementById(LATEST_UPDATE.scriptId)?.textContent ?? null);
  const enter: Element | null = page.title.querySelector(ENTER);
  if (!(enter instanceof HTMLButtonElement)) return;
  const shown: ChangelogEntry | null = settleWhatsNew(page.store, latest);
  if (shown === null) return;
  const seen = (): void => markSeen(page.store, shown.version);
  const view: WhatsNewView = mountWhatsNewView(page.title, shown, seen);
  enter.addEventListener(
    'click',
    (): void => {
      seen();
      view.close();
    },
    { once: true },
  );
}
