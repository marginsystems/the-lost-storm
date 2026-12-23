import { el } from './dom.ts';

export const WORD_REVEAL = {
  stepMs: 34,
  spanMs: 760,
  index: '--word',
  step: '--word-step',
} as const;

export function wordsOf(line: string): readonly string[] {
  return line.split(/\s+/).filter((word: string): boolean => word !== '');
}

export function wordStepMs(words: number): number {
  return words <= 1 ? 0 : Math.min(WORD_REVEAL.stepMs, WORD_REVEAL.spanMs / (words - 1));
}

export function revealWords(node: HTMLElement, line: string): void {
  const words: readonly string[] = wordsOf(line);
  node.replaceChildren();
  node.style.setProperty(WORD_REVEAL.step, `${wordStepMs(words.length).toFixed(1)}ms`);
  words.forEach((word: string, index: number): void => {
    if (index > 0) node.append(' ');
    const part: HTMLSpanElement = el('span', 'word', node);
    part.textContent = word;
    part.style.setProperty(WORD_REVEAL.index, String(index));
  });
}
