import { el } from './dom.ts';

interface PaintFades {
  readonly grouped: readonly string[];
  readonly alone: readonly string[];
  readonly rising: readonly string[];
  readonly turning: readonly string[];
  readonly still: readonly string[];
  readonly scroll: number;
}

export const PAINT_FADES: PaintFades = {
  grouped: ['large dim grown', 'large round grown', 'large round dim', 'round dim cut'],
  alone: ['dull dim', 'dull shifted', 'dull dim shifted'],
  rising: ['bar'],
  turning: ['bar'],
  still: ['square'],
  scroll: 6,
};

export interface FadeTray {
  roll(turn: number): void;
}

function layTray(manner: string, shapes: readonly string[], over: HTMLElement): HTMLElement {
  const tray: HTMLDivElement = el('div', `rehearsal-fades ${manner}`, over);
  for (const shape of shapes) el('div', 'fade-paint', el('div', `fade ${shape}`, tray));
  return tray;
}

export function layFades(over: HTMLElement): FadeTray {
  layTray('alone', PAINT_FADES.alone, over);
  layTray('rising', PAINT_FADES.rising, over);
  layTray('turning', PAINT_FADES.turning, over);
  layTray('still', PAINT_FADES.still, over);
  const scroller: HTMLDivElement = el('div', 'fade round scroll', layTray('grouped', PAINT_FADES.grouped, over));
  el('div', 'fade-paint', scroller);
  return {
    roll(turn: number): void {
      scroller.scrollTop = turn * PAINT_FADES.scroll;
    },
  };
}
