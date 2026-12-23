import type { KeyValueStore } from '../backend/backend.ts';
import { el } from '../hud/dom.ts';
import { createBrowserStore } from '../storage.ts';
import { TITLE_SCREEN } from '../title-screen.ts';
import { rotateHintShows, TOUCH } from './touch-map.ts';
import { VEIL } from '../veil.ts';
import { t } from '../../sim/text/translate.ts';

const STORMS: string = '#fade, #lobby-veil';
const ROTATE_ICON: string = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="10" y="4" width="12" height="24" rx="2"/><path d="M14.5 24.5h3"/></svg>';

export function startRotateHint(): void {
  const storms: readonly Element[] = [...document.querySelectorAll(STORMS)];
  const inSight = (): boolean => document.body.classList.contains(TITLE_SCREEN.playingClass) && !storms.some((storm: Element): boolean => storm.classList.contains(VEIL.coverClass));
  const rotate: HTMLDivElement = el('div', 'tc-rotate', document.body);
  rotate.setAttribute('role', 'status');
  rotate.innerHTML = ROTATE_ICON;
  const words: HTMLDivElement = el('div', '', rotate);
  el('b', '', words).textContent = t('Turn your phone sideways');
  el('span', '', words).textContent = t('The storm needs room.');
  const portrait: MediaQueryList = window.matchMedia('(orientation: portrait)');
  let portraitSince: number = performance.now();
  const seenStore: KeyValueStore = createBrowserStore();
  let rotateDismissed: boolean = seenStore.read(TOUCH.rotateSeenKey) !== null;
  let rotateShown: boolean = false;
  let rotateTimer: number | undefined;
  let wasInSight: boolean = inSight();
  const showRotate = (): void => {
    const shownFor: number = performance.now() - portraitSince;
    const on: boolean = rotateHintShows(portrait.matches, shownFor, rotateDismissed, wasInSight);
    rotate.classList.toggle('on', on);
    if (on && !rotateShown) {
      rotateShown = true;
      seenStore.write(TOUCH.rotateSeenKey, '1');
    }
    if (!on && rotateShown) rotateDismissed = true;
    window.clearTimeout(rotateTimer);
    if (on) rotateTimer = window.setTimeout(showRotate, TOUCH.rotateHintMs - shownFor);
    else if (wasInSight && !rotateDismissed && shownFor < 0) rotateTimer = window.setTimeout(showRotate, -shownFor);
  };
  portrait.addEventListener('change', (): void => {
    portraitSince = Math.max(portraitSince, performance.now());
    showRotate();
  });
  rotate.addEventListener('pointerdown', (): void => {
    rotateDismissed = true;
    showRotate();
  });
  const watch: MutationObserver = new MutationObserver((): void => {
    const now: boolean = inSight();
    if (now === wasInSight) return;
    wasInSight = now;
    portraitSince = performance.now() + (now ? TOUCH.rotateAfterMs : 0);
    showRotate();
  });
  for (const watched of [document.body, ...storms]) watch.observe(watched, { attributes: true, attributeFilter: ['class'] });
  showRotate();
}
