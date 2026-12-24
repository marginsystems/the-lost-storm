import { el } from './dom.ts';

const PART_MARK: string = ' · ';

export function lineParts(line: string): readonly string[] {
  return line.split(PART_MARK).map((part: string, index: number): string => index === 0 ? part : PART_MARK + part);
}

export function setParts(node: HTMLElement, line: string): boolean {
  if (node.textContent === line) return false;
  node.replaceChildren(...lineParts(line).map((part: string): HTMLSpanElement => {
    const span: HTMLSpanElement = el('span', 'line-part', null);
    span.textContent = part;
    return span;
  }));
  return true;
}
