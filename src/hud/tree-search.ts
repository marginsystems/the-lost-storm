import { t } from '../../sim/text/translate.ts';
import { el, setText } from './dom.ts';
import type { HudApi } from './hud-api.ts';
import { focusOf, placeVerdict } from './gear-focus.ts';
import { finderTold, litPlaces, NO_FINDER, pressedStep, stepFinder } from './tree-finder.ts';
import type { FinderEvent, TreeFinder } from './tree-finder.ts';
import { createFinderView } from './tree-finder-view.ts';
import type { FinderView } from './tree-finder-view.ts';
import { TREE_LIGHT } from './tree-light-model.ts';
import type { TreeLight } from './tree-light.ts';
import { matchedPlaces } from './tree-match.ts';

export interface SearchPlace {
  readonly id: string;
  readonly button: HTMLElement;
}

export interface PlaceAdvice {
  readonly from: string;
  readonly places: readonly string[];
  readonly at: string;
}

export interface TreeSearch {
  rest(): void;
  mark(advice: PlaceAdvice): void;
}

export interface TreeSearchParts {
  readonly search: HTMLInputElement;
  readonly viewport: HTMLElement;
  readonly api: HudApi;
  readonly places: readonly SearchPlace[];
  readonly light: Pick<TreeLight, 'show'> | null;
  readonly find: (id: string) => void;
  readonly over: () => void;
}

function duskOf(state: TreeFinder): number {
  if (litPlaces(state).length === 0) return TREE_LIGHT.dusk.none;
  if (state.found === null) return TREE_LIGHT.dusk.advice;
  return state.at === null ? TREE_LIGHT.dusk.search : TREE_LIGHT.dusk.standing;
}

export function wireTreeSearch({ search, viewport, api, places, light, find, over }: TreeSearchParts): TreeSearch {
  const content = api.world.content;
  const suggest = el('button', 'chart-zoom chart-suggest', null);
  suggest.type = 'button';
  suggest.textContent = t('Suggestions');
  search.after(suggest);
  let last: string | null = null;
  let finder: TreeFinder = NO_FINDER;
  let adviser: string = '';
  const show = (event: FinderEvent): void => {
    const next: TreeFinder = stepFinder(finder, event);
    if (next === finder) return;
    finder = next;
    const lit: ReadonlySet<string> = new Set<string>(litPlaces(finder));
    viewport.classList.toggle('searching', finder.found !== null);
    for (const place of places) place.button.classList.toggle('match', lit.has(place.id));
    light?.show({ lit: [...lit], at: finder.at, dusk: duskOf(finder) });
    bar.tell(finderTold(finder), adviser);
  };
  const step = (by: 1 | -1): void => {
    show({ type: 'step', by });
    if (finder.at !== null) find(finder.at);
  };
  const clear = (): void => {
    search.value = '';
    show({ type: 'clear' });
  };
  const bar: FinderView = createFinderView(viewport, { step, clear, over });
  suggest.addEventListener('click', (): void => {
    search.value = '';
    const priority = focusOf(api).priority;
    const ranked = places.filter((place): boolean => place.button.matches('.available:not(.unheld), .no_points:not(.unheld)')).map((place) => {
      const verdict = placeVerdict(api, place.id);
      const score: number = priority === 'damage' ? verdict.damage : priority === 'survival' ? verdict.toughness : verdict.power;
      return { id: place.id, score };
    }).filter((entry): boolean => entry.score > 0).toSorted((a, b): number => b.score - a.score).slice(0, 3);
    const index = (ranked.findIndex((entry): boolean => entry.id === last) + 1) % Math.max(1, ranked.length);
    const next = ranked[index];
    setText(suggest, next === undefined ? t('No gains yet') : t('Suggestion {index}/{count}', { index: index + 1, count: ranked.length }), true);
    if (next === undefined) {
      show({ type: 'search', places: null });
      return;
    }
    last = next.id;
    show({ type: 'suggest', place: next.id });
    find(next.id);
  });
  search.addEventListener('input', (): void => show({ type: 'search', places: matchedPlaces(content, api.world.player.allocated, search.value) }));
  search.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.code === 'Escape') return;
    event.stopPropagation();
    const by: 1 | -1 | null = pressedStep(event);
    if (by !== null) step(by);
  });
  search.addEventListener('keyup', (event: KeyboardEvent): void => event.stopPropagation());
  return {
    rest(): void {
      last = null;
      setText(suggest, t('Suggestions'), true);
      show({ type: 'rest' });
      show({ type: 'held', allocated: api.world.player.allocated });
    },
    mark(advice: PlaceAdvice): void {
      search.value = '';
      adviser = advice.from;
      show({ type: 'mark', places: advice.places, at: advice.at, allocated: api.world.player.allocated });
      find(advice.at);
    },
  };
}
