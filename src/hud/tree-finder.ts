export interface FinderMark {
  readonly id: string;
  readonly held: boolean;
}

export interface TreeFinder {
  readonly found: readonly string[] | null;
  readonly marks: readonly FinderMark[];
  readonly suggested: string | null;
  readonly at: string | null;
}

export type FinderEvent =
  | { readonly type: 'search'; readonly places: readonly string[] | null }
  | { readonly type: 'step'; readonly by: 1 | -1 }
  | { readonly type: 'mark'; readonly places: readonly string[]; readonly at: string; readonly allocated: readonly string[] }
  | { readonly type: 'suggest'; readonly place: string }
  | { readonly type: 'rest' }
  | { readonly type: 'clear' }
  | { readonly type: 'held'; readonly allocated: readonly string[] };

export type FinderSource = 'search' | 'advice';

export interface FinderTold {
  readonly source: FinderSource;
  readonly count: number;
  readonly index: number | null;
}

export const NO_FINDER: TreeFinder = { found: null, marks: [], suggested: null, at: null };

function steppable(state: TreeFinder): readonly string[] {
  return state.found ?? state.marks.map((mark: FinderMark): string => mark.id);
}

function stepped(places: readonly string[], at: string | null, by: 1 | -1): string | null {
  const from: number = at === null ? -1 : places.indexOf(at);
  if (from < 0) return places.at(by > 0 ? 0 : -1) ?? null;
  return places[(from + by + places.length) % places.length] ?? null;
}

function withoutTaken(state: TreeFinder, allocated: readonly string[]): TreeFinder {
  const marks: readonly FinderMark[] = state.marks.filter((mark: FinderMark): boolean => allocated.includes(mark.id) === mark.held);
  if (marks.length === state.marks.length) return state;
  const gone: boolean = state.found === null && !marks.some((mark: FinderMark): boolean => mark.id === state.at);
  return { ...state, marks, at: gone ? null : state.at };
}

export function stepFinder(state: TreeFinder, event: FinderEvent): TreeFinder {
  switch (event.type) {
    case 'search':
      return { ...state, found: event.places, suggested: null, at: null };
    case 'step': {
      const at: string | null = stepped(steppable(state), state.at, event.by);
      return at === null ? state : { ...state, suggested: null, at };
    }
    case 'mark':
      return { found: null, marks: [...new Set<string>(event.places)].map((id: string): FinderMark => ({ id, held: event.allocated.includes(id) })), suggested: null, at: event.at };
    case 'suggest':
      return { ...state, found: null, suggested: event.place, at: event.place };
    case 'rest':
      return state.suggested === null ? state : { ...state, suggested: null, at: null };
    case 'clear':
      return state.found === null ? NO_FINDER : { ...state, found: null, at: null };
    case 'held':
      return withoutTaken(state, event.allocated);
  }
  return state;
}

export function pressedStep(press: Pick<KeyboardEvent, 'code' | 'shiftKey' | 'isComposing'>): 1 | -1 | null {
  if (press.isComposing || (press.code !== 'Enter' && press.code !== 'NumpadEnter')) return null;
  return press.shiftKey ? -1 : 1;
}

export function litPlaces(state: TreeFinder): readonly string[] {
  const places: readonly string[] = steppable(state);
  return state.suggested === null || places.includes(state.suggested) ? places : [...places, state.suggested];
}

export function finderTold(state: TreeFinder): FinderTold | null {
  const places: readonly string[] = steppable(state);
  if (state.found === null && places.length === 0) return null;
  const index: number = state.at === null ? -1 : places.indexOf(state.at);
  return { source: state.found === null ? 'advice' : 'search', count: places.length, index: index < 0 ? null : index };
}
