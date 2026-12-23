import type { FrameView } from './frame-meter.ts';

export const TITLE_ROOM = { hudClass: 'title-due' } as const;

export function titleDue(view: FrameView, naming: boolean): boolean {
  return view === 'veiled' || naming;
}
