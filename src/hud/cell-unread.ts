import { isUnidentified } from '../../sim/identify.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { el } from './dom.ts';

export const CELL_UNREAD = {
  cell: 'unread',
  mark: 'cell-unread',
  glyph: '?',
} as const;

const marked: WeakSet<HTMLElement> = new WeakSet<HTMLElement>();

export function markUnread(cell: HTMLElement, item: ItemInstance | null): void {
  const unread: boolean = item !== null && isUnidentified(item);
  if (unread && !marked.has(cell)) {
    marked.add(cell);
    const mark: HTMLDivElement = el('div', CELL_UNREAD.mark, cell);
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = CELL_UNREAD.glyph;
    mark.getBoundingClientRect();
  }
  cell.classList.toggle(CELL_UNREAD.cell, unread);
}
