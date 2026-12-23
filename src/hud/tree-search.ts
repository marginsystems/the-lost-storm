import { t } from '../../sim/text/translate.ts';
import { el, setText } from './dom.ts';
import type { HudApi } from './hud-api.ts';
import { focusOf, placeVerdict } from './gear-focus.ts';
import { chartMatches } from './chart-model.ts';

export interface SearchPlace {
  readonly id: string;
  readonly button: HTMLElement;
}

export interface TreeSearch {
  rest(): void;
}

export function wireTreeSearch(search: HTMLInputElement, viewport: HTMLElement, api: HudApi, places: readonly SearchPlace[], find: (id: string) => void, changed: () => void): TreeSearch {
  const content = api.world.content;
  const suggest = el('button', 'chart-zoom chart-suggest', null);
  suggest.type = 'button';
  suggest.textContent = t('Suggestions');
  search.after(suggest);
  let last: string | null = null;
  suggest.addEventListener('click', (): void => {
    search.value = '';
    showMatches();
    const priority = focusOf(api).priority;
    const ranked = places.filter((place): boolean => place.button.matches('.available:not(.unheld), .no_points:not(.unheld)')).map((place) => {
      const verdict = placeVerdict(api, place.id);
      const score: number = priority === 'damage' ? verdict.damage : priority === 'survival' ? verdict.toughness : verdict.power;
      return { id: place.id, score };
    }).filter((entry): boolean => entry.score > 0).toSorted((a, b): number => b.score - a.score).slice(0, 3);
    const index = (ranked.findIndex((entry): boolean => entry.id === last) + 1) % Math.max(1, ranked.length);
    const next = ranked[index];
    setText(suggest, next === undefined ? t('No gains yet') : t('Suggestion {index}/{count}', { index: index + 1, count: ranked.length }), true);
    if (next === undefined) return;
    last = next.id;
    find(next.id);
  });
  const showMatches = (): void => {
    const found: ReadonlySet<string> | null = chartMatches(content, search.value);
    viewport.classList.toggle('searching', found !== null);
    for (const place of places) place.button.classList.toggle('match', found !== null && found.has(place.id));
    changed();
  };
  let findIndex: number = 0;
  search.addEventListener('input', (): void => {
    findIndex = 0;
    showMatches();
  });
  search.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.code === 'Escape') return;
    event.stopPropagation();
    if (event.code !== 'Enter') return;
    const found: readonly SearchPlace[] = places.filter((place: SearchPlace): boolean => place.button.classList.contains('match'));
    const next: SearchPlace | undefined = found[findIndex % Math.max(1, found.length)];
    if (next === undefined) return;
    findIndex += 1;
    find(next.id);
  });
  search.addEventListener('keyup', (event: KeyboardEvent): void => event.stopPropagation());
  return {
    rest(): void {
      last = null;
      setText(suggest, t('Suggestions'), true);
    },
  };
}
