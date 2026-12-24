import { el, label } from './dom.ts';

export const PAINT_LINE = { word: 'counted' } as const;

export function layLine(parent: HTMLElement | null): HTMLElement {
  const line: HTMLDivElement = el('div', 'rehearsal-line', parent);
  line.setAttribute('aria-hidden', 'true');
  el('div', 'rehearsal-line-back', line);
  label('rehearsal-line-word', PAINT_LINE.word, line);
  return line;
}
