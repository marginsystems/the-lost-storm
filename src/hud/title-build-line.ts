import type { Content } from '../../sim/content/types.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { createSessionStore, stripSearchParam } from '../party/invite-link.ts';
import type { SharedBuild } from './build-share.ts';
import { BUILD_SHARE, captureSharedBuild, clearStoredBuild, sharedBuildLine } from './build-share.ts';
import { el, label } from './dom.ts';
import lineCss from './title-build-line.css?inline';
import { t } from '../../sim/text/translate.ts';

export const TITLE_BUILD_LINE = {
  styleId: 'title-build-line-style',
  lineClass: 'title-build-line',
  dismissedClass: 'dismissed',
  forgottenEvent: 'the-lost-storm:shared-build-forgotten',
} as const;

export function forgetSharedBuild(store: KeyValueStore): void {
  clearStoredBuild(store);
  stripSearchParam(BUILD_SHARE.param);
  window.dispatchEvent(new Event(TITLE_BUILD_LINE.forgottenEvent));
}

function mountLine(host: HTMLElement, text: string, onDismiss: () => void): HTMLDivElement {
  const line: HTMLDivElement = el('div', TITLE_BUILD_LINE.lineClass, host);
  line.setAttribute('role', 'status');
  label('title-build-text', text, line);
  const dismiss: HTMLButtonElement = el('button', 'title-build-dismiss', line);
  dismiss.type = 'button';
  dismiss.setAttribute('aria-label', t('Dismiss shared build'));
  dismiss.textContent = '×';
  dismiss.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    onDismiss();
  });
  return line;
}

export function mountTitleBuildLine(hosts: readonly HTMLElement[], content: Content, touch: boolean): readonly HTMLDivElement[] {
  const session: KeyValueStore = createSessionStore();
  const shared: SharedBuild | null = captureSharedBuild(window.location.search, content, session);
  const stored: string | null = session.read(BUILD_SHARE.storageKey);
  if (shared !== null && stored !== null && session.write(BUILD_SHARE.storageKey, stored)) stripSearchParam(BUILD_SHARE.param);
  const text: string | null = shared === null ? null : sharedBuildLine(content, shared, touch);
  if (text === null) return [];
  if (document.getElementById(TITLE_BUILD_LINE.styleId) === null) {
    const style: HTMLStyleElement = el('style', '', document.head);
    style.id = TITLE_BUILD_LINE.styleId;
    style.textContent = lineCss;
  }
  const forget = (): void => forgetSharedBuild(session);
  const lines: readonly HTMLDivElement[] = hosts.map((host: HTMLElement): HTMLDivElement => mountLine(host, text, forget));
  window.addEventListener(TITLE_BUILD_LINE.forgottenEvent, (): void => {
    for (const line of lines) {
      line.classList.add(TITLE_BUILD_LINE.dismissedClass);
      line.inert = true;
    }
  });
  return lines;
}
