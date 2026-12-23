import { gateView } from '../title-gate/frame.ts';
import { gateUrls } from '../title-gate/pictures.ts';
import { whenIdle } from '../when-idle.ts';
import { LEAVE } from './leave.ts';
import { saveData } from './media-play.ts';

export const AHEAD = {
  signs: ['pointerover', 'pointerdown', 'focusin'],
  settleMs: 2500,
} as const;

export type AheadHurry = 'low' | 'high';

export interface Ahead {
  reached(): void;
  settled(): void;
}

export function gatePicture(width: number, height: number): string {
  return gateUrls(gateView(width, height).name).plate;
}

export function createAhead(ask: (hurry: AheadHurry) => void, thrifty: boolean): Ahead {
  let asked: boolean = false;
  const once = (hurry: AheadHurry): void => {
    if (asked) return;
    asked = true;
    ask(hurry);
  };
  return {
    reached: (): void => once('high'),
    settled(): void {
      if (!thrifty) once('low');
    },
  };
}

export function wireAhead(): void {
  const ahead: Ahead = createAhead((hurry: AheadHurry): void => {
    const picture: HTMLImageElement = new Image();
    picture.fetchPriority = hurry;
    picture.src = gatePicture(window.innerWidth, window.innerHeight);
  }, saveData());
  const notice = (event: Event): void => {
    if (event.target instanceof Element && event.target.closest(LEAVE.linkSelector) !== null) ahead.reached();
  };
  for (const sign of AHEAD.signs) document.addEventListener(sign, notice, { passive: true });
  const rest = (): void => void window.setTimeout((): void => whenIdle((): void => ahead.settled()), AHEAD.settleMs);
  if (document.readyState === 'complete') rest();
  else window.addEventListener('load', rest, { once: true });
}
