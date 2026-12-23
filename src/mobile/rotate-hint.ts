import type { KeyValueStore } from '../backend/backend.ts';
import { CALM } from '../hud/calm.ts';
import { el } from '../hud/dom.ts';
import { hudSeen } from '../hud/hud-gate.ts';
import { createBrowserStore } from '../storage.ts';
import { TITLE_SCREEN } from '../title-screen.ts';
import { rotateHintFree, rotateHintShows, TOUCH } from './touch-map.ts';
import { VEIL } from '../veil.ts';
import { t } from '../../sim/text/translate.ts';

const GATE_ATTRIBUTE: string = 'data-hud-gate';
const STORMS: string = '#fade, #lobby-veil';
const LESSON = { hint: '.hud-hint', hintShown: 'visible', walkShown: 'intro' } as const;
const ROTATE_ICON: string = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="10" y="4" width="12" height="24" rx="2"/><path d="M14.5 24.5h3"/></svg>';

interface Lesson {
  readonly element: Element;
  readonly shown: string;
}

export function startRotateHint(hudRoot: HTMLElement, stick: HTMLElement): void {
  const storms: readonly Element[] = [...document.querySelectorAll(STORMS)];
  const lessons: readonly Lesson[] = [{ element: stick, shown: LESSON.walkShown }, ...[...hudRoot.querySelectorAll(LESSON.hint)].map((element: Element): Lesson => ({ element, shown: LESSON.hintShown }))];
  const inSight = (): boolean => document.body.classList.contains(TITLE_SCREEN.playingClass) && hudSeen(document.body.dataset['hudGate']) && !storms.some((storm: Element): boolean => storm.classList.contains(VEIL.coverClass));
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
  const busy = (): boolean => hudRoot.classList.contains(CALM.underFireClass) || lessons.some(({ element, shown }: Lesson): boolean => element.classList.contains(shown));
  const free = (): boolean => rotateHintFree(inSight(), busy(), rotateShown);
  let wasFree: boolean = free();
  const showRotate = (): void => {
    const shownFor: number = performance.now() - portraitSince;
    const on: boolean = rotateHintShows(portrait.matches, shownFor, rotateDismissed, wasFree);
    rotate.classList.toggle('on', on);
    if (on && !rotateShown) {
      rotateShown = true;
      seenStore.write(TOUCH.rotateSeenKey, '1');
    }
    if (!on && rotateShown) rotateDismissed = true;
    window.clearTimeout(rotateTimer);
    if (on) rotateTimer = window.setTimeout(showRotate, TOUCH.rotateHintMs - shownFor);
    else if (wasFree && !rotateDismissed && shownFor < 0) rotateTimer = window.setTimeout(showRotate, -shownFor);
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
    const now: boolean = free();
    if (now === wasFree) return;
    wasFree = now;
    portraitSince = performance.now() + (now ? TOUCH.rotateAfterMs : 0);
    showRotate();
  });
  for (const watched of [document.body, hudRoot, ...storms, ...lessons.map(({ element }: Lesson): Element => element)]) watch.observe(watched, { attributes: true, attributeFilter: ['class', GATE_ATTRIBUTE] });
  showRotate();
}
