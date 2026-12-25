export interface LetterCutter {
  segment(text: string): Iterable<{ readonly segment: string }>;
}

function cutterOf(scope: object): LetterCutter | null {
  return 'Segmenter' in scope ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;
}

export function lettersOf(text: string, scope: object = Intl): readonly string[] {
  const cutter: LetterCutter | null = cutterOf(scope);
  return cutter === null ? Array.from(text) : Array.from(cutter.segment(text), (part: { readonly segment: string }): string => part.segment);
}
