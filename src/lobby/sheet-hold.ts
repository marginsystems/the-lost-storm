import type { Timers } from '../backend/backend.ts';

export const SHEET_HOLD = { ms: 600 } as const;

export type SizeWatch = (changed: () => void) => () => void;

export interface HoldTimes {
  readonly above: SizeWatch;
  readonly timers: Timers;
}

export function sizeOf(element: Element): SizeWatch {
  return (changed: () => void): (() => void) => {
    const watch: ResizeObserver = new ResizeObserver(changed);
    watch.observe(element);
    return (): void => watch.disconnect();
  };
}

export function holdAtTop(scroller: Pick<HTMLElement, 'scrollTop'>, held: Pick<HTMLElement, 'offsetTop'>, { above, timers }: HoldTimes): void {
  const place = (): void => {
    scroller.scrollTop = held.offsetTop;
  };
  place();
  timers.after(SHEET_HOLD.ms, above(place));
}
