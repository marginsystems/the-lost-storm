import type { ContentText } from '../../sim/content/content-text.ts';

let kept: ContentText = new Map();

export function keepSourceText(text: ContentText): void {
  kept = text;
}

export function sourceText(path: string, shown: string): string {
  return kept.get(path)?.source ?? shown;
}
