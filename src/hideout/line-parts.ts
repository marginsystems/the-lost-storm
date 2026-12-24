import type { ItemInstance } from '../../sim/world/types.ts';
import type { NamedPart } from './named-items.ts';
import type { PlaceSpan, Span } from './named-places.ts';

export type LinePart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'item'; readonly text: string; readonly item: ItemInstance; readonly unsure: boolean }
  | { readonly kind: 'place'; readonly text: string; readonly place: string };

interface PlacedPart extends Span {
  readonly part: NamedPart;
}

function placed(parts: readonly NamedPart[]): readonly PlacedPart[] {
  let start: number = 0;
  return parts.map((part: NamedPart): PlacedPart => {
    const from: number = start;
    start += part.text.length;
    return { start: from, end: start, part };
  });
}

export function itemSpans(parts: readonly NamedPart[]): readonly Span[] {
  return placed(parts).filter(({ part }: PlacedPart): boolean => part.item !== null).map(({ start, end }: PlacedPart): Span => ({ start, end }));
}

export function lineParts(items: readonly NamedPart[], places: readonly PlaceSpan[]): readonly LinePart[] {
  return placed(items).flatMap(({ part, start, end }: PlacedPart): LinePart[] => {
    if (part.item !== null) return [{ kind: 'item', text: part.text, item: part.item, unsure: part.unsure }];
    const parts: LinePart[] = [];
    let from: number = start;
    const upTo = (to: number): void => {
      if (to > from) parts.push({ kind: 'text', text: part.text.slice(from - start, to - start) });
    };
    for (const span of places) {
      if (span.start < start || span.end > end) continue;
      upTo(span.start);
      parts.push({ kind: 'place', text: part.text.slice(span.start - start, span.end - start), place: span.place });
      from = span.end;
    }
    upTo(end);
    return parts;
  });
}
