import progressCss from './progress-rise.css?inline';
import { createBrowserTimers } from '../browser-timers.ts';
import { createBannerPoints } from './banner-points.ts';
import type { BannerPoints } from './banner-points.ts';
import { el, label, setText } from './dom.ts';
import { t, tn } from '../../sim/text/translate.ts';
import { flyReward } from './reward-flight.ts';
import { gainXp, overflow, shownXp, tallyDue } from './xp-tally.ts';
import type { TallyGain, XpTally } from './xp-tally.ts';

export const PROGRESS_RISE = {
  checkMs: 120,
  removeMs: 900,
  levelHoldMs: 1700,
  pointTint: '#ffc765',
} as const;

export interface ProgressRise {
  xp(amount: number): void;
  level(level: number, points: number): void;
  more(points: number): void;
}

interface ShownTally {
  readonly element: HTMLDivElement;
  readonly text: HTMLDivElement;
}

function pointsLine(points: number): string {
  return tn('{count} skill point gained', '{count} skill points gained', points);
}

function enter(element: HTMLElement): void {
  element.getBoundingClientRect();
  element.classList.add('in');
}

function leave(element: HTMLElement): void {
  element.classList.remove('in');
  element.classList.add('out');
  window.setTimeout((): void => element.remove(), PROGRESS_RISE.removeMs);
}

function sendPoint(from: HTMLElement): void {
  if (!from.isConnected) return;
  const box: DOMRect = from.getBoundingClientRect();
  flyReward({ from: { x: box.left + box.width / 2, y: box.top + box.height / 2 }, to: 'chart', tint: PROGRESS_RISE.pointTint, look: 'mote' });
}

export function createProgressRise(anchor: HTMLElement): ProgressRise {
  const style: HTMLStyleElement = el('style', '', document.head);
  style.textContent = progressCss;
  const layer: HTMLDivElement = el('div', 'progress-rise', anchor);
  let live: XpTally | null = null;
  let shown: ShownTally | null = null;
  let floating: HTMLDivElement[] = [];
  let nextId: number = 1;
  let watch: number | null = null;
  let banner: HTMLDivElement | null = null;
  let bannerTimer: number | null = null;
  let held: number = 0;
  const bannerPoints: BannerPoints<HTMLDivElement> = createBannerPoints<HTMLDivElement>({
    timers: createBrowserTimers(),
    write: (line: HTMLDivElement, count: number): void => void setText(line, pointsLine(count), true),
    send: sendPoint,
  });

  const release = (): void => {
    if (shown !== null) {
      const element: HTMLDivElement = shown.element;
      leave(element);
      floating = floating.filter((node: HTMLDivElement): boolean => node !== element);
    }
    live = null;
    shown = null;
  };

  const check = (): void => {
    watch = null;
    if (live === null) return;
    if (tallyDue(live, performance.now())) {
      release();
      return;
    }
    watch = window.setTimeout(check, PROGRESS_RISE.checkMs);
  };

  const gained = (amount: number): void => {
    const gain: TallyGain = gainXp(live, amount, performance.now(), nextId);
    if (!gain.merged) release();
    live = gain.tally;
    const words: string = t('+{xp} XP', { xp: shownXp(gain.tally.amount) });
    if (gain.merged && shown !== null) {
      setText(shown.text, words, true);
    } else {
      nextId += 1;
      const element: HTMLDivElement = el('div', 'xp-rise', layer);
      const text: HTMLDivElement = label('xp-rise-text', words, element);
      shown = { element, text };
      floating.push(element);
      const dropped: readonly HTMLDivElement[] = overflow(floating);
      for (const old of dropped) leave(old);
      floating = floating.filter((node: HTMLDivElement): boolean => !dropped.includes(node));
      enter(element);
    }
    watch ??= window.setTimeout(check, PROGRESS_RISE.checkMs);
  };

  return {
    xp(amount: number): void {
      if (amount <= 0) return;
      if (banner !== null) held += amount;
      else gained(amount);
    },
    more: (points: number): void => bannerPoints.more(points),
    level(level: number, points: number): void {
      release();
      bannerPoints.end();
      if (banner !== null) leave(banner);
      if (bannerTimer !== null) window.clearTimeout(bannerTimer);
      const element: HTMLDivElement = el('div', 'level-rise', layer);
      label('level-rise-word', t('Level'), element);
      label('level-rise-number', String(level), element);
      if (points > 0) bannerPoints.begin(label('level-rise-sub', pointsLine(points), element), points);
      banner = element;
      enter(element);
      bannerTimer = window.setTimeout((): void => {
        bannerTimer = null;
        if (banner !== element) return;
        banner = null;
        bannerPoints.end();
        leave(element);
        if (held > 0) gained(held);
        held = 0;
      }, PROGRESS_RISE.levelHoldMs);
    },
  };
}
