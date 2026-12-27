import { el, replay, retrigger, setClass, setText } from './dom.ts';
import { leaveCard } from './leaving-card.ts';

export interface SheetAction {
  readonly name: string;
  readonly ask: string | null;
  readonly refusal: string | null;
  readonly stays?: true;
  readonly run: () => void;
}

export interface SheetView {
  readonly key: string;
  readonly card: HTMLElement;
  readonly main: SheetAction | null;
  readonly other: SheetAction | null;
  readonly preview?: SheetAction;
  readonly light?: string;
}

export interface BagSheet {
  show(view: SheetView, cell: HTMLElement): void;
  hide(): void;
  shown(): string | null;
}

export const BAG_SHEET = {
  open: 'open',
  picked: 'picked',
  turned: 'turned',
  short: 'short',
  height: '--sheet-height',
  from: '--sheet-from',
  to: '--sheet-to',
  past: 'bag-sheet-past',
  away: 'away',
  still: 'still',
  bare: 'bare',
  lit: 'lit',
  light: '--sheet-light',
  settleMs: 700,
} as const;

export interface SheetPause {
  start(now: number): void;
  over(now: number): boolean;
}

export function createSheetPause(): SheetPause {
  let until: number = 0;
  return {
    start(now: number): void {
      until = now + BAG_SHEET.settleMs;
    },
    over: (now: number): boolean => now >= until,
  };
}

interface SheetButton {
  set(action: SheetAction | null, live: boolean): void;
}

function sheetButton(parent: HTMLElement, className: string, pause: SheetPause): SheetButton {
  const button: HTMLButtonElement = el('button', className, parent);
  button.type = 'button';
  let held: SheetAction | null = null;
  let asked: boolean = false;
  button.addEventListener('click', (): void => {
    if (held === null || !pause.over(performance.now())) return;
    if (held.refusal !== null) {
      retrigger(button, 'deny');
      setText(button, held.refusal, true);
      return;
    }
    if (asked || held.ask === null) {
      if (held.stays === true) pause.start(performance.now());
      held.run();
      return;
    }
    asked = true;
    button.classList.add('asking');
    setText(button, held.ask, true);
  });
  return {
    set(action: SheetAction | null, live: boolean): void {
      held = action;
      asked = false;
      button.inert = action === null;
      setClass(button, BAG_SHEET.away, action === null);
      button.classList.remove('asking', 'deny');
      button.classList.toggle(BAG_SHEET.short, action !== null && action.refusal !== null);
      if (action !== null) setText(button, action.name, live);
    },
  };
}

export function createBagSheet(panel: HTMLElement): BagSheet {
  const element: HTMLDivElement = el('div', 'bag-sheet', panel);
  const body: HTMLDivElement = el('div', 'bag-sheet-body', element);
  const row: HTMLDivElement = el('div', 'bag-sheet-actions', element);
  const pause: SheetPause = createSheetPause();
  const main: SheetButton = sheetButton(row, 'bag-sheet-main', pause);
  const preview: SheetButton = sheetButton(row, 'bag-sheet-preview', pause);
  const other: SheetButton = sheetButton(row, 'bag-sheet-other', pause);
  element.inert = true;
  let key: string | null = null;
  let cell: HTMLElement | null = null;
  const pick = (next: HTMLElement | null): void => {
    cell?.classList.remove(BAG_SHEET.picked);
    cell = next;
    cell?.classList.add(BAG_SHEET.picked);
  };
  element.addEventListener('transitionend', (event: TransitionEvent): void => {
    if (event.target === element && key === null) body.replaceChildren();
  });
  return {
    show(view: SheetView, from: HTMLElement): void {
      const live: boolean = key !== null;
      const before: number = body.offsetHeight;
      const past: HTMLElement | null = live ? leaveCard(body, body.firstElementChild, body, BAG_SHEET.past) : null;
      key = view.key;
      body.classList.remove(BAG_SHEET.turned);
      body.replaceChildren(view.card, ...(past === null ? [] : [past]));
      setClass(row, BAG_SHEET.still, !live);
      setClass(row, BAG_SHEET.bare, view.main === null && view.other === null && view.preview === undefined);
      setClass(row, 'with-preview', view.preview !== undefined);
      main.set(view.main, live);
      preview.set(view.preview ?? null, live);
      other.set(view.other, live);
      const after: number = body.offsetHeight;
      element.inert = false;
      element.classList.add(BAG_SHEET.open);
      pick(from);
      from.style.setProperty(BAG_SHEET.height, `${element.offsetHeight}px`);
      row.classList.remove(BAG_SHEET.still);
      from.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (view.light !== undefined) {
        element.style.setProperty(BAG_SHEET.light, view.light);
        replay(element, BAG_SHEET.lit);
      }
      if (!live) return;
      body.style.setProperty(BAG_SHEET.from, `${before}px`);
      body.style.setProperty(BAG_SHEET.to, `${after}px`);
      replay(body, BAG_SHEET.turned);
    },
    hide(): void {
      if (key === null) return;
      key = null;
      pick(null);
      element.inert = true;
      element.classList.remove(BAG_SHEET.open);
    },
    shown: (): string | null => key,
  };
}
