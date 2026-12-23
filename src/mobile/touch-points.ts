import { createCountBadge, nextCalling } from '../hud/menu.ts';
import type { CountBadge } from '../hud/menu.ts';

export interface TouchPoints {
  dress(button: HTMLElement): void;
  show(points: number): void;
}

export const TOUCH_POINTS = {
  calling: 'calling',
  open: '.hud-panel.tree-panel.open',
} as const;

export function createTouchPoints(root: HTMLElement): TouchPoints {
  let button: HTMLElement | null = null;
  let badge: CountBadge | null = null;
  let held: number = 0;
  let calling: boolean = false;
  const call = (next: boolean): void => {
    if (next === calling) return;
    calling = next;
    button?.classList.toggle(TOUCH_POINTS.calling, next);
  };
  return {
    dress(next: HTMLElement): void {
      button = next;
      badge = createCountBadge(next);
      next.addEventListener('click', (): void => call(false));
    },
    show(points: number): void {
      if (points === held) return;
      call(nextCalling(calling, held, points, root.querySelector(TOUCH_POINTS.open) !== null));
      held = points;
      badge?.(points);
    },
  };
}
