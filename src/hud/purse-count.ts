import { el, replay } from './dom.ts';

export const PURSE_COUNT = {
  ms: 460,
  still: '(prefers-reduced-motion: reduce)',
} as const;

export function countedGold(from: number, to: number, elapsed: number): number {
  const rest: number = 1 - Math.min(1, Math.max(0, elapsed / PURSE_COUNT.ms));
  return Math.round(to + (from - to) * rest * rest * rest);
}

export function changeText(change: number): string {
  return change > 0 ? `+${change}` : `−${Math.abs(change)}`;
}

export interface PurseCount {
  show(gold: number, live: boolean): number;
  refuse(): void;
}

export function createPurseCount(purse: HTMLElement, text: HTMLElement, tells: boolean): PurseCount {
  const change: HTMLSpanElement | null = tells ? el('span', 'purse-change', purse) : null;
  change?.setAttribute('aria-hidden', 'true');
  let wanted: number | null = null;
  let shown: number = 0;
  let from: number = 0;
  let began: number = 0;
  let frame: number = 0;

  const write = (gold: number): void => {
    shown = gold;
    text.textContent = String(gold);
  };
  const step = (): void => {
    if (wanted === null) return;
    write(countedGold(from, wanted, performance.now() - began));
    frame = shown === wanted ? 0 : window.requestAnimationFrame(step);
  };

  return {
    show(gold: number, live: boolean): number {
      if (gold === wanted) return 0;
      const before: number | null = wanted;
      wanted = gold;
      window.cancelAnimationFrame(frame);
      frame = 0;
      if (before === null || !live) {
        write(gold);
        return 0;
      }
      if (window.matchMedia(PURSE_COUNT.still).matches) {
        write(gold);
        return gold - before;
      }
      if (change !== null) {
        change.textContent = changeText(gold - before);
        change.classList.toggle('spent', gold < before);
        replay(change, 'told');
      }
      from = shown;
      began = performance.now();
      frame = window.requestAnimationFrame(step);
      return gold - before;
    },
    refuse: (): void => replay(purse, 'refused'),
  };
}
