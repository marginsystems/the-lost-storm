import { t } from '../../sim/text/translate.ts';
import { setText } from '../hud/dom.ts';
import type { OneOpen } from '../hud/one-open.ts';
import type { PartyFlow } from './party-flow.ts';
import type { PartyState } from './party-model.ts';
import type { PartyListing, PartyMember } from './party-protocol.ts';
import type { SelfRow } from './finder.ts';
import { dueFind, emptyText, FINDER, placeText, selfRow, sizeText, summaryText } from './finder.ts';

export const FINDER_VIEW = { leaveMs: 600, checkMs: 1000 } as const;

export interface FinderViewOptions {
  readonly slot: HTMLElement;
  readonly panels: OneOpen;
  readonly flow: Pick<PartyFlow, 'state' | 'finder' | 'open' | 'find' | 'join' | 'subscribe'>;
  readonly zoneName: (zone: string) => string | null;
  readonly now: () => number;
}

interface Row {
  readonly element: HTMLLIElement;
  readonly place: HTMLSpanElement;
  readonly size: HTMLSpanElement;
  readonly join: HTMLButtonElement;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const made: HTMLElementTagNameMap[K] = document.createElement(tag);
  made.className = className;
  parent.append(made);
  return made;
}

function button(parent: HTMLElement, text: string): HTMLButtonElement {
  const made: HTMLButtonElement = make('button', 'finder-action', parent);
  made.type = 'button';
  made.textContent = text;
  return made;
}

function fadeOut(element: HTMLElement): void {
  element.classList.add('leaving');
  window.setTimeout((): void => element.remove(), FINDER_VIEW.leaveMs);
}

export function startFinderView(options: FinderViewOptions): () => void {
  const { flow, panels, zoneName, now } = options;
  const box: HTMLDivElement = make('div', 'finder', options.slot);
  const inner: HTMLDivElement = make('div', 'finder-inner', box);
  const header: HTMLButtonElement = make('button', 'finder-header', inner);
  header.type = 'button';
  make('span', 'finder-title', header).textContent = t(FINDER.title);
  const summary: HTMLSpanElement = make('span', 'finder-summary', header);
  const body: HTMLDivElement = make('div', 'finder-body', inner);
  const bodyInner: HTMLDivElement = make('div', 'finder-body-inner', body);
  const self: HTMLDivElement = make('div', 'finder-self', bodyInner);
  const selfInner: HTMLDivElement = make('div', 'finder-self-inner', self);
  make('span', 'finder-dot', selfInner);
  const selfText: HTMLSpanElement = make('span', 'finder-self-text', selfInner);
  const selfButton: HTMLButtonElement = button(selfInner, t(FINDER.list));
  const list: HTMLUListElement = make('ul', 'finder-list', bodyInner);
  const empty: HTMLDivElement = make('div', 'finder-empty', bodyInner);
  const emptyLine: HTMLSpanElement = make('span', 'finder-empty-text', empty);
  emptyLine.textContent = t(FINDER.empty);
  const rows: Map<string, Row> = new Map<string, Row>();
  let askedAt: number | null = null;
  let heard: readonly PartyListing[] = flow.state().found;
  let answered: boolean = false;
  let said: string = '';
  let row: SelfRow = 'none';
  let mine: string = '';
  let timer: number = 0;

  const expanded = (): boolean => box.classList.contains('expanded');

  const ask = (): void => {
    if (!dueFind(expanded(), askedAt, now())) return;
    if (flow.find()) askedAt = now();
  };

  body.inert = true;

  const collapse = (): void => {
    box.classList.remove('expanded');
    body.inert = true;
    window.clearInterval(timer);
    panels.closed(collapse);
  };

  header.addEventListener('click', (): void => {
    if (expanded()) {
      collapse();
      return;
    }
    box.classList.add('expanded');
    body.inert = false;
    panels.opened(collapse);
    askedAt = null;
    ask();
    timer = window.setInterval(ask, FINDER_VIEW.checkMs);
  });

  selfButton.addEventListener('click', (): void => {
    if (row !== 'none') flow.open(row === 'list');
  });

  const tell = (text: string): void => {
    if (text === said) return;
    said = text;
    for (const old of summary.querySelectorAll('.finder-count:not(.leaving)')) if (old instanceof HTMLElement) fadeOut(old);
    if (text !== '') make('span', 'finder-count', summary).textContent = text;
  };

  const rowFor = (listing: PartyListing): Row => {
    const element: HTMLLIElement = document.createElement('li');
    element.className = 'finder-row';
    const line: HTMLDivElement = make('div', 'finder-row-inner', element);
    const text: HTMLDivElement = make('div', 'finder-row-text', line);
    make('span', 'finder-name', text).textContent = listing.name;
    const place: HTMLSpanElement = make('span', 'finder-place', text);
    const size: HTMLSpanElement = make('span', 'finder-size', line);
    const join: HTMLButtonElement = button(line, t(FINDER.join));
    join.addEventListener('click', (): void => {
      if (!flow.join(listing.name)) return;
      join.disabled = true;
      collapse();
    });
    return { element, place, size, join };
  };

  const showSelf = (state: PartyState): void => {
    row = selfRow(state);
    const own: string = `${String(state.open)}:${state.members.map((member: PartyMember): string => member.name).join(',')}`;
    if (own !== mine && mine !== '' && expanded()) {
      askedAt = null;
      ask();
    }
    mine = own;
    setText(emptyLine, emptyText(row), true);
    self.classList.toggle('shown', row !== 'none');
    self.classList.toggle('listed', row === 'stop');
    if (row === 'none') return;
    setText(selfText, row === 'stop' ? t(FINDER.listed) : t(FINDER.unlisted), true);
    setText(selfButton, row === 'stop' ? t(FINDER.stop) : t(FINDER.list), true);
  };

  const showList = (state: PartyState): void => {
    const listings: readonly PartyListing[] = state.found;
    if (listings !== heard) answered = true;
    heard = listings;
    tell(summaryText(listings));
    empty.classList.toggle('shown', answered && listings.length === 0);
    const keys: ReadonlySet<string> = new Set<string>(listings.map((listing: PartyListing): string => listing.name));
    for (const [key, old] of rows) {
      if (keys.has(key)) continue;
      rows.delete(key);
      fadeOut(old.element);
    }
    let before: HTMLLIElement | null = null;
    for (const listing of listings.toReversed()) {
      const key: string = listing.name;
      const known: Row | undefined = rows.get(key);
      const shown: Row = known ?? rowFor(listing);
      if (known === undefined) {
        rows.set(key, shown);
        list.insertBefore(shown.element, before);
      }
      setText(shown.place, placeText(listing, zoneName), known !== undefined);
      setText(shown.size, sizeText(listing), known !== undefined);
      shown.join.disabled = false;
      before = shown.element;
    }
  };

  const render = (): void => {
    const available: boolean = flow.finder();
    box.classList.toggle('shown', available);
    box.inert = !available;
    if (!available) collapse();
    const state: PartyState = flow.state();
    showSelf(state);
    showList(state);
  };

  render();
  return flow.subscribe(render);
}
